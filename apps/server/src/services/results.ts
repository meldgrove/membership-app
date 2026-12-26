import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { DIMENSIONS, type Dimension } from "@membership/shared/dimensions";
import { peerAverage, scoresOf, type DimensionScores, type RoundResults } from "@membership/shared/scoring";
import type { ClosedRound, DimensionDetail, Results } from "@membership/shared/api/member";
import { audit, type LogActor } from "../core/audit";
import { today } from "../core/dates";
import type { DbOrTx, Tx } from "../db/client";
import { organizations, rounds } from "../db/schema";
import { notFound } from "../http/errors";
import { experimentCards, withoutState } from "./experiments";
import { isActive } from "./organizations";
import { answersOf, type Round } from "./rounds";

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
  scores: scoresOf(round.results),
});

/** Average the latest closed scores of active organizations. Only admin analytics includes everyone. */
export async function averageScores(
  db: DbOrTx,
  excludeOrganizationId: string | null,
): Promise<DimensionScores> {
  const { rows } = await db.execute<{ results: RoundResults }>(sql`
    select distinct on (r.organization_id) r.results
    from rounds r join organizations o on o.id = r.organization_id
    where r.closed_at is not null and ${isActive(today())}
      ${excludeOrganizationId === null ? sql`` : sql`and r.organization_id <> ${excludeOrganizationId}`}
    order by r.organization_id, r.number desc`);
  return peerAverage(rows.map((row) => scoresOf(row.results)));
}

export async function focusOf(db: DbOrTx, organizationId: string): Promise<Dimension[]> {
  const [row] = await db
    .select({ focus: organizations.focus })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  return row?.focus ?? [];
}

export async function resultsFor(db: DbOrTx, organizationId: string): Promise<Results> {
  const closed = await closedRounds(db, organizationId);
  return {
    rounds: closed.map(toClosedRound),
    peers: await averageScores(db, organizationId),
    focus: await focusOf(db, organizationId),
  };
}

const MAX_SUGGESTIONS = 3;

/** One dimension in a closed round, by default the newest. */
export async function dimensionDetail(
  db: DbOrTx,
  organizationId: string,
  dimension: Dimension,
  roundId?: string,
): Promise<DimensionDetail> {
  const closed = await closedRounds(db, organizationId);
  const index = roundId ? closed.findIndex((round) => round.id === roundId) : closed.length - 1;
  const round = closed[index];
  if (!round) throw notFound();
  const before = closed[index - 1];
  const answers = await answersOf(db, round.id);
  const previous = before && (await answersOf(db, before.id));
  const cards = await experimentCards(db, organizationId);
  return {
    dimension,
    round: toClosedRound(round),
    result: round.results.dimensions[dimension],
    peers: (await averageScores(db, organizationId))[dimension],
    history: closed.map((one) => ({
      number: one.number,
      closedAt: one.closedAt.toISOString(),
      score: one.results.dimensions[dimension].score,
    })),
    statements: round.statements
      .filter((statement) => statement.dimension === dimension)
      .map(({ id, text }) => ({
        id,
        text,
        answer: answers.get(id) ?? null,
        previous: previous?.get(id),
      })),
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
