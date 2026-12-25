import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { z } from "zod";
import type {
  checkInSchema,
  finishRunSchema,
  Run,
  RunDetail,
  startRunSchema,
  updateRunSchema,
} from "@membership/shared/api/member";
import { audit, type LogActor } from "../core/audit";
import { addDays, today } from "../core/dates";
import type { DbOrTx, Tx } from "../db/client";
import { checkIns, experiments, runs, users } from "../db/schema";
import { conflict, notFound, validationError } from "../http/errors";
import { publishedExperiment } from "./experiments";
import { lockOrganization } from "./people";

type Row = {
  run: typeof runs.$inferSelect;
  experiment: typeof experiments.$inferSelect;
  owner: { id: string; name: string; email: string } | null;
  last: typeof checkIns.$inferSelect | null;
};

export function toRun({ run, experiment, owner, last }: Row): Run {
  return {
    id: run.id,
    experiment: { id: experiment.id, dimension: experiment.dimension, title: experiment.title },
    status: run.status,
    owner: owner && { id: owner.id, name: owner.name || owner.email },
    startedOn: run.startedOn,
    checkInEveryDays: run.checkInEveryDays,
    nextCheckInOn: run.nextCheckInOn,
    lastCheckIn: last && { state: last.state, createdAt: last.createdAt.toISOString() },
    finishedAt: run.finishedAt?.toISOString() ?? null,
    outcome: run.outcome,
  };
}

/** An organization's runs with their experiment, owner and last check-in: running first, then newest. */
export async function runRows(db: DbOrTx, organizationId: string, runId?: string): Promise<Row[]> {
  const latest = db
    .selectDistinctOn([checkIns.runId])
    .from(checkIns)
    .orderBy(checkIns.runId, desc(checkIns.createdAt))
    .as("latest");
  return (await db
    .select({
      run: runs,
      experiment: experiments,
      owner: { id: users.id, name: users.name, email: users.email },
      last: {
        id: latest.id,
        runId: latest.runId,
        authorId: latest.authorId,
        state: latest.state,
        note: latest.note,
        createdAt: latest.createdAt,
      },
    })
    .from(runs)
    .innerJoin(experiments, eq(experiments.id, runs.experimentId))
    .leftJoin(users, eq(users.id, runs.ownerId))
    .leftJoin(latest, eq(latest.runId, runs.id))
    .where(and(eq(runs.organizationId, organizationId), runId ? eq(runs.id, runId) : undefined))
    .orderBy(sql`(${runs.status} = 'running') desc`, desc(runs.createdAt))) as Row[];
}

/** A run with everything the organization wrote about it. */
export async function runDetail(db: DbOrTx, organizationId: string, runId: string): Promise<RunDetail> {
  const [row] = await runRows(db, organizationId, runId);
  if (!row) throw notFound();
  const history = await db
    .select({ checkIn: checkIns, author: { id: users.id, name: users.name, email: users.email } })
    .from(checkIns)
    .leftJoin(users, eq(users.id, checkIns.authorId))
    .where(eq(checkIns.runId, runId))
    .orderBy(desc(checkIns.createdAt), desc(checkIns.id));
  return {
    ...toRun(row),
    steps: row.run.steps,
    success: row.experiment.success,
    stepsDone: row.run.stepsDone,
    goal: row.run.goal,
    learning: row.run.learning,
    checkIns: history.map(({ checkIn, author }) => ({
      id: checkIn.id,
      state: checkIn.state,
      note: checkIn.note,
      author: author && { id: author.id, name: author.name || author.email },
      createdAt: checkIn.createdAt.toISOString(),
    })),
  };
}

type Actor = LogActor & { organization: { id: string; name: string } };

async function requireOwner(tx: Tx, organizationId: string, ownerId: string) {
  const [owner] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, ownerId), eq(users.organizationId, organizationId), isNotNull(users.joinedAt)));
  if (!owner) throw validationError({ ownerId: "Choose someone from your organization who has joined" });
}

export async function startRun(tx: Tx, actor: Actor, input: z.infer<typeof startRunSchema>): Promise<Run> {
  const { organization } = actor;
  // One start at a time, so the same experiment cannot run twice.
  await lockOrganization(tx, organization.id);
  const experiment = await publishedExperiment(tx, input.experimentId);
  await requireOwner(tx, organization.id, input.ownerId);
  const running = await tx.$count(
    runs,
    and(
      eq(runs.organizationId, organization.id),
      eq(runs.experimentId, experiment.id),
      eq(runs.status, "running"),
    ),
  );
  if (running > 0) throw conflict("Your organization already runs this experiment", "already_running");
  const [run] = await tx
    .insert(runs)
    .values({
      ...input,
      organizationId: organization.id,
      steps: experiment.steps,
      startedOn: today(),
      nextCheckInOn: addDays(today(), input.checkInEveryDays),
    })
    .returning();
  await logRun(tx, "experiment.started", actor, experiment.title.de);
  const [row] = await runRows(tx, organization.id, run!.id);
  return toRun(row!);
}

const logRun = (tx: Tx, action: string, actor: Actor, subject: string) =>
  audit(tx, { category: "member", action, actor, organization: actor.organization, subject });

/** Locks a run of the organization that has not finished. */
async function lockRunning(tx: Tx, organizationId: string, runId: string) {
  const [row] = await tx
    .select({ run: runs, experiment: experiments })
    .from(runs)
    .innerJoin(experiments, eq(experiments.id, runs.experimentId))
    .where(and(eq(runs.id, runId), eq(runs.organizationId, organizationId)))
    .for("update", { of: runs });
  if (!row) throw notFound();
  if (row.run.status !== "running") throw conflict("This experiment has already ended", "run_finished");
  return row;
}

export async function updateRun(
  tx: Tx,
  organizationId: string,
  runId: string,
  input: z.infer<typeof updateRunSchema>,
): Promise<RunDetail> {
  const { run } = await lockRunning(tx, organizationId, runId);
  if (input.ownerId && input.ownerId !== run.ownerId) await requireOwner(tx, organizationId, input.ownerId);
  if (input.stepsDone?.some((step) => step >= run.steps.length))
    throw validationError({ stepsDone: "This step does not exist" });
  const stepsDone = input.stepsDone && [...new Set(input.stepsDone)].sort((a, b) => a - b);
  if (Object.keys(input).length > 0)
    await tx
      .update(runs)
      .set({ ...input, stepsDone })
      .where(eq(runs.id, runId));
  return runDetail(tx, organizationId, runId);
}

export async function checkIn(
  tx: Tx,
  actor: Actor,
  runId: string,
  input: z.infer<typeof checkInSchema>,
): Promise<RunDetail> {
  const { run } = await lockRunning(tx, actor.organization.id, runId);
  await tx.insert(checkIns).values({ ...input, runId, authorId: actor.id, createdAt: new Date() });
  await tx
    .update(runs)
    .set({ nextCheckInOn: addDays(today(), run.checkInEveryDays) })
    .where(eq(runs.id, runId));
  return runDetail(tx, actor.organization.id, runId);
}

export async function finishRun(
  tx: Tx,
  actor: Actor,
  runId: string,
  input: z.infer<typeof finishRunSchema>,
): Promise<RunDetail> {
  const { experiment } = await lockRunning(tx, actor.organization.id, runId);
  await tx
    .update(runs)
    .set({ ...input, finishedAt: new Date(), nextCheckInOn: null })
    .where(eq(runs.id, runId));
  await logRun(tx, "experiment.finished", actor, experiment.title.de);
  return runDetail(tx, actor.organization.id, runId);
}
