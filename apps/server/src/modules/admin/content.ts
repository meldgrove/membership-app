import { and, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import {
  experimentSchema,
  statementOrderSchema,
  statementSchema,
  type AdminExperiment,
  type AdminExperimentList,
  type StatementList,
} from "@membership/shared/api/admin";
import { DIMENSIONS, type Dimension } from "@membership/shared/dimensions";
import type { LogAction } from "@membership/shared/log-actions";
import type { Admin } from "../../auth/admin";
import { audit } from "../../core/audit";
import { getDb, type DbOrTx, type Tx } from "../../db/client";
import { experiments, runs, statements } from "../../db/schema";
import type { AdminEnv } from "../../http/env";
import { conflict, notFound, validationError } from "../../http/errors";
import { idParam, jsonBody, requireAdmin } from "../../http/middleware";

const router = new Hono<AdminEnv>();

const log = (tx: Tx, actor: Admin, action: LogAction, subject: string) =>
  audit(tx, { category: "admin", action, actor, subject });

// ---- Statements. Rounds keep the texts they opened with, so nothing here touches them.

async function statementUses(db: DbOrTx): Promise<Map<string, number>> {
  const { rows } = await db.execute<{ id: string; uses: number }>(sql`
    select s->>'id' as id, count(distinct r.id) as uses
    from rounds r, jsonb_array_elements(r.statements) s group by 1`);
  return new Map(rows.map((row) => [row.id, row.uses]));
}

async function statementList(db: DbOrTx): Promise<StatementList> {
  const [rows, uses] = await Promise.all([
    db.select().from(statements).orderBy(statements.position, statements.id),
    statementUses(db),
  ]);
  return {
    statements: DIMENSIONS.flatMap((dimension) =>
      rows
        .filter((row) => row.dimension === dimension)
        .map((row) => ({ ...row, uses: uses.get(row.id) ?? 0 })),
    ),
  };
}

/** One change at a time, so positions stay in order. */
async function changeStatements(run: (tx: Tx) => Promise<void>): Promise<StatementList> {
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('membership.statements'))`);
    await run(tx);
  });
  return statementList(getDb());
}

async function lastPosition(tx: Tx, dimension: Dimension): Promise<number> {
  const [row] = await tx
    .select({ last: sql<number>`coalesce(max(${statements.position}), 0)` })
    .from(statements)
    .where(eq(statements.dimension, dimension));
  return row!.last + 1;
}

async function findStatement(tx: Tx, id: string) {
  const [row] = await tx.select().from(statements).where(eq(statements.id, id));
  if (!row) throw notFound();
  return row;
}

router.get("/content/statements", async (c) => {
  requireAdmin(c);
  return c.json(await statementList(getDb()));
});

router.post("/content/statements", async (c) => {
  const admin = requireAdmin(c);
  const input = await jsonBody(c, statementSchema);
  const list = await changeStatements(async (tx) => {
    await tx.insert(statements).values({ ...input, position: await lastPosition(tx, input.dimension) });
    await log(tx, admin, "content.statement_created", input.text.de);
  });
  return c.json(list, 201);
});

router.put("/content/statements/order", async (c) => {
  const admin = requireAdmin(c);
  const { dimension, ids } = await jsonBody(c, statementOrderSchema);
  const list = await changeStatements(async (tx) => {
    const rows = await tx
      .select({ id: statements.id })
      .from(statements)
      .where(eq(statements.dimension, dimension));
    const known = new Set(rows.map((row) => row.id));
    if (ids.length !== known.size || new Set(ids).size !== ids.length || !ids.every((id) => known.has(id)))
      throw validationError({ ids: "The statements have changed. Load the page again." });
    if (ids.length === 0) return;
    await tx
      .update(statements)
      .set({ position: sql`array_position(${sql.param(ids)}::uuid[], ${statements.id})` })
      .where(and(eq(statements.dimension, dimension), inArray(statements.id, ids)));
    await log(tx, admin, "content.statements_reordered", dimension);
  });
  return c.json(list);
});

router.put("/content/statements/:id", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  const input = await jsonBody(c, statementSchema);
  const list = await changeStatements(async (tx) => {
    const before = await findStatement(tx, id);
    const position =
      before.dimension === input.dimension ? before.position : await lastPosition(tx, input.dimension);
    await tx
      .update(statements)
      .set({ ...input, position })
      .where(eq(statements.id, id));
    await log(tx, admin, "content.statement_updated", input.text.de);
  });
  return c.json(list);
});

router.delete("/content/statements/:id", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  const list = await changeStatements(async (tx) => {
    const statement = await findStatement(tx, id);
    if ((await statementUses(tx)).has(id)) throw conflict("A round has asked this statement", "in_use");
    await tx.delete(statements).where(eq(statements.id, id));
    await log(tx, admin, "content.statement_deleted", statement.text.de);
  });
  return c.json(list);
});

// ---- Experiments

async function adminExperiments(db: DbOrTx, id?: string): Promise<AdminExperiment[]> {
  const rows = await db
    .select({ experiment: experiments, uses: db.$count(runs, eq(runs.experimentId, experiments.id)) })
    .from(experiments)
    .where(id ? eq(experiments.id, id) : undefined)
    .orderBy(experiments.createdAt, sql`${experiments.title}->>'de'`);
  return DIMENSIONS.flatMap((dimension) =>
    rows
      .filter((row) => row.experiment.dimension === dimension)
      .map(({ experiment: { createdAt: _, ...experiment }, uses }) => ({ ...experiment, uses })),
  );
}

async function adminExperiment(db: DbOrTx, id: string): Promise<AdminExperiment> {
  const [experiment] = await adminExperiments(db, id);
  if (!experiment) throw notFound();
  return experiment;
}

router.get("/content/experiments", async (c) => {
  requireAdmin(c);
  return c.json({ experiments: await adminExperiments(getDb()) } satisfies AdminExperimentList);
});

router.post("/content/experiments", async (c) => {
  const admin = requireAdmin(c);
  const input = await jsonBody(c, experimentSchema);
  const experiment = await getDb().transaction(async (tx) => {
    const [row] = await tx.insert(experiments).values(input).returning({ id: experiments.id });
    await log(tx, admin, "content.experiment_created", input.title.de);
    return adminExperiment(tx, row!.id);
  });
  return c.json(experiment, 201);
});

router.put("/content/experiments/:id", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  const input = await jsonBody(c, experimentSchema);
  const experiment = await getDb().transaction(async (tx) => {
    const changed = await tx
      .update(experiments)
      .set(input)
      .where(eq(experiments.id, id))
      .returning({ id: experiments.id });
    if (changed.length === 0) throw notFound();
    await log(tx, admin, "content.experiment_updated", input.title.de);
    return adminExperiment(tx, id);
  });
  return c.json(experiment);
});

router.delete("/content/experiments/:id", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  await getDb().transaction(async (tx) => {
    // Locked, so nobody starts it while it goes.
    await tx.select().from(experiments).where(eq(experiments.id, id)).for("update");
    const experiment = await adminExperiment(tx, id);
    if (experiment.uses > 0) throw conflict("An organization has tried this experiment", "in_use");
    await tx.delete(experiments).where(eq(experiments.id, id));
    await log(tx, admin, "content.experiment_deleted", experiment.title.de);
  });
  return c.json({ ok: true });
});

export default router;
