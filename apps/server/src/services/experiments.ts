import { and, asc, desc, eq } from "drizzle-orm";
import { DIMENSIONS, type Dimension } from "@membership/shared/dimensions";
import { MIN_RESPONDENTS, weakestDimensions, type DimensionScores } from "@membership/shared/scoring";
import type { Experiment, ExperimentCard, ExperimentList, RunOutcome } from "@membership/shared/api/member";
import type { DbOrTx } from "../db/client";
import { experiments, runs } from "../db/schema";
import { notFound } from "../http/errors";

type Card = ExperimentCard & { published: boolean };

/** Every experiment as one organization sees it, in the order of the dimensions. */
export async function experimentCards(db: DbOrTx, organizationId: string): Promise<Card[]> {
  const rows = await db.select().from(experiments).orderBy(asc(experiments.createdAt), asc(experiments.id));
  const outcomes = await outcomesByExperiment(db);
  const own = await db
    .selectDistinctOn([runs.experimentId], {
      experimentId: runs.experimentId,
      id: runs.id,
      status: runs.status,
      outcome: runs.outcome,
    })
    .from(runs)
    .where(eq(runs.organizationId, organizationId))
    .orderBy(runs.experimentId, desc(runs.createdAt));
  return DIMENSIONS.flatMap((dimension) => rows.filter((row) => row.dimension === dimension)).map((row) => {
    const run = own.find((one) => one.experimentId === row.id);
    return {
      id: row.id,
      dimension: row.dimension,
      title: row.title,
      summary: row.summary,
      effort: row.effort,
      weeks: row.weeks,
      outcomes: outcomes.get(row.id) ?? null,
      run: run ? { id: run.id, status: run.status, outcome: run.outcome } : null,
      published: row.published,
    };
  });
}

/** Counts each organization's newest finished run; too few organizations stay hidden. */
async function outcomesByExperiment(db: DbOrTx) {
  const finished = await db
    .selectDistinctOn([runs.experimentId, runs.organizationId], {
      experimentId: runs.experimentId,
      outcome: runs.outcome,
    })
    .from(runs)
    .where(eq(runs.status, "done"))
    .orderBy(runs.experimentId, runs.organizationId, desc(runs.finishedAt));
  const counts = new Map<string, Record<RunOutcome, number>>();
  for (const { experimentId, outcome } of finished) {
    if (!outcome) continue;
    const count = counts.get(experimentId) ?? { worked: 0, partly: 0, not: 0 };
    count[outcome] += 1;
    counts.set(experimentId, count);
  }
  return new Map(
    [...counts].filter(([, count]) => count.worked + count.partly + count.not >= MIN_RESPONDENTS),
  );
}

const MAX_SUGGESTED = 3;

/** The best next steps: focus first, then the weakest dimensions. Before any results: one per dimension. */
export function suggest(
  cards: Pick<Card, "id" | "dimension" | "run">[],
  focus: Dimension[],
  scores: DimensionScores | null,
): string[] {
  const order = [...new Set([...focus, ...(scores ? weakestDimensions(scores) : []), ...DIMENSIONS])];
  const untried = order.map((dimension) => cards.filter((card) => card.dimension === dimension && !card.run));
  const picked = scores ? untried.flat() : untried.flatMap((list) => list.slice(0, 1));
  return picked.slice(0, MAX_SUGGESTED).map((card) => card.id);
}

export function experimentList(
  cards: Card[],
  focus: Dimension[],
  scores: DimensionScores | null,
): ExperimentList {
  const published = cards.filter((card) => card.published);
  return { suggested: suggest(published, focus, scores), experiments: published.map(withoutState) };
}

export const withoutState = ({ published: _published, ...card }: Card): ExperimentCard => card;

/** An unpublished experiment stays readable for organizations that tried it. */
export async function experimentDetail(
  db: DbOrTx,
  organizationId: string,
  experimentId: string,
): Promise<Experiment> {
  const card = (await experimentCards(db, organizationId)).find((one) => one.id === experimentId);
  if (!card || (!card.published && !card.run)) throw notFound();
  const [row] = await db.select().from(experiments).where(eq(experiments.id, experimentId));
  if (!row) throw notFound();
  return { ...withoutState(card), goal: row.goal, steps: row.steps, success: row.success };
}

export async function publishedExperiment(db: DbOrTx, experimentId: string) {
  const [row] = await db
    .select()
    .from(experiments)
    .where(and(eq(experiments.id, experimentId), eq(experiments.published, true)));
  if (!row) throw notFound();
  return row;
}
