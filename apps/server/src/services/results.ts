import { and, asc, desc, eq, isNotNull, ne } from "drizzle-orm";
import { DIMENSIONS, type Dimension } from "@membership/shared/dimensions";
import {
  computeResults,
  DISAGREEMENT_SPREAD,
  peerAverage,
  scoresOf,
  type DimensionScores,
  type RoundResults,
} from "@membership/shared/scoring";
import type { ClosedRound, DimensionDetail, Results } from "@membership/shared/api/member";
import { audit, type LogActor } from "../core/audit";
import { organizationState } from "../core/organization";
import type { DbOrTx, Tx } from "../db/client";
import { organizations, rounds } from "../db/schema";
import { notFound } from "../http/errors";
import { experimentCards, withoutState } from "./experiments";
import { ownAnswers, type Round } from "./rounds";

type Closed = Round & { results: RoundResults; closedAt: Date };

/** Closed rounds, oldest first. Results of an open round never leave the database. */
export async function closedRounds(db: DbOrTx, organizationId: string): Promise<Closed[]> {
  return (await db
    .select()
    .from(rounds)
    .where(and(eq(rounds.organizationId, organizationId), isNotNull(rounds.closedAt)))
    .orderBy(asc(rounds.number))) as Closed[];
}

export const toClosedRound = (round: Closed): ClosedRound => ({
  id: round.id,
  number: round.number,
  closedAt: round.closedAt.toISOString(),
  respondents: round.results.respondents,
  invited: round.invited ?? round.results.respondents,
  scores: scoresOf(round.results),
});

/** The average of the other active organizations' newest results. */
export async function peerScores(db: DbOrTx, organizationId: string): Promise<DimensionScores> {
  const newest = await db
    .selectDistinctOn([rounds.organizationId], { organization: organizations, results: rounds.results })
    .from(rounds)
    .innerJoin(organizations, eq(organizations.id, rounds.organizationId))
    .where(and(isNotNull(rounds.closedAt), ne(rounds.organizationId, organizationId)))
    .orderBy(rounds.organizationId, desc(rounds.number));
  return peerAverage(
    newest
      .filter((row) => organizationState(row.organization) === "active")
      .map((row) => scoresOf(row.results!)),
  );
}

/** One person's own answers to a round; null when they did not take part. */
async function ownResult(db: DbOrTx, round: Round, personId: string) {
  const own = await ownAnswers(db, round.id, personId);
  if (!own.submittedAt) return null;
  const values = new Map(own.answers.map((answer) => [answer.statementId, answer.value]));
  const scores = scoresOf(
    computeResults(
      round.statements.map(({ id, dimension }) => ({
        statementId: id,
        dimension,
        value: values.get(id) ?? null,
      })),
      1,
    ),
  );
  return { values, scores };
}

export async function focusOf(db: DbOrTx, organizationId: string): Promise<Dimension[]> {
  const [row] = await db
    .select({ focus: organizations.focus })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  return row?.focus ?? [];
}

export async function resultsFor(
  db: DbOrTx,
  person: { id: string; organizationId: string },
): Promise<Results> {
  const closed = await closedRounds(db, person.organizationId);
  const newest = closed.at(-1);
  return {
    rounds: closed.map(toClosedRound),
    peers: await peerScores(db, person.organizationId),
    mine: newest ? ((await ownResult(db, newest, person.id))?.scores ?? null) : null,
    focus: await focusOf(db, person.organizationId),
  };
}

const MAX_SUGGESTIONS = 3;

/** One dimension in a closed round, by default the newest. */
export async function dimensionDetail(
  db: DbOrTx,
  person: { id: string; organizationId: string },
  dimension: Dimension,
  roundId?: string,
): Promise<DimensionDetail> {
  const closed = await closedRounds(db, person.organizationId);
  const index = roundId ? closed.findIndex((round) => round.id === roundId) : closed.length - 1;
  const round = closed[index];
  if (!round) throw notFound();
  const before = closed[index - 1];
  const own = await ownResult(db, round, person.id);
  const cards = await experimentCards(db, person.organizationId);
  return {
    dimension,
    round: toClosedRound(round),
    result: round.results.dimensions[dimension],
    peers: (await peerScores(db, person.organizationId))[dimension],
    mine: own?.scores[dimension] ?? null,
    history: closed.map((one) => ({
      number: one.number,
      closedAt: one.closedAt.toISOString(),
      score: one.results.dimensions[dimension].score,
    })),
    statements: round.statements
      .filter((statement) => statement.dimension === dimension)
      .map(({ id, text }) => {
        const result = round.results.statements?.[id] ?? null;
        return {
          id,
          text,
          result,
          previous: before?.results.statements?.[id]?.average ?? null,
          disagreement: (result?.spread ?? 0) >= DISAGREEMENT_SPREAD,
          ...(own ? { mine: own.values.get(id) ?? null } : {}),
        };
      }),
    suggestions: cards
      .filter((card) => card.published && card.dimension === dimension && !card.run)
      .slice(0, MAX_SUGGESTIONS)
      .map(withoutState),
  };
}

export async function changeFocus(
  tx: Tx,
  actor: LogActor & { organization: { id: string; name: string } },
  focus: Dimension[],
) {
  await tx.update(organizations).set({ focus }).where(eq(organizations.id, actor.organization.id));
  await audit(tx, {
    category: "member",
    action: "focus.changed",
    actor,
    organization: actor.organization,
    subject: DIMENSIONS.filter((dimension) => focus.includes(dimension)).join(", "),
  });
}
