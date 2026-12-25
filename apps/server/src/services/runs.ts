import { desc, eq, sql } from "drizzle-orm";
import type { Run } from "@membership/shared/api/member";
import type { DbOrTx } from "../db/client";
import { checkIns, experiments, runs, users } from "../db/schema";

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
export async function runRows(db: DbOrTx, organizationId: string): Promise<Row[]> {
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
    .where(eq(runs.organizationId, organizationId))
    .orderBy(sql`(${runs.status} = 'running') desc`, desc(runs.createdAt))) as Row[];
}
