import { and, asc, desc, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { DIMENSIONS } from "@membership/shared/dimensions";
import type { MemberRole } from "@membership/shared/roles";
import { computeResults, type Answer } from "@membership/shared/scoring";
import type {
  OrganizationState,
  Questionnaire,
  RoundList,
  RoundSummary,
  SavedAnswer,
  Statement,
} from "@membership/shared/api/member";
import { audit, type LogActor } from "../core/audit";
import { addDays, addMonths, dayOf, today } from "../core/dates";
import { organizationState } from "../core/organization";
import { getSettings } from "../core/settings";
import type { DbOrTx, Tx } from "../db/client";
import { answers, organizations, rounds, statements, users } from "../db/schema";
import { sendEmail } from "../email/enqueue";
import { conflict, notFound, validationError } from "../http/errors";
import { lockOrganization } from "./people";
import { resultsReadyEmail, roundOpenedEmail } from "./round-emails";

export type Round = typeof rounds.$inferSelect;
type Organization = { id: string; name: string };
type Lead = LogActor & { organization: Organization };

const ofOrganization = (organizationId: string) => eq(rounds.organizationId, organizationId);

/**
 * Locks a round, so that saving and submitting happen one after another. Locks
 * are always taken in the order round, organization, people; otherwise two
 * changes could wait for each other forever.
 */
async function lockRound(tx: Tx, roundId: string, organizationId: string): Promise<Round> {
  const [round] = await tx
    .select()
    .from(rounds)
    .where(and(eq(rounds.id, roundId), ofOrganization(organizationId)))
    .for("update");
  if (!round) throw notFound();
  return round;
}

/** The organization's open round, locked. */
export async function lockOpenRound(tx: Tx, organizationId: string): Promise<Round | undefined> {
  const [round] = await tx
    .select()
    .from(rounds)
    .where(and(ofOrganization(organizationId), isNull(rounds.closedAt)))
    .for("update");
  return round;
}

// ---- Reading

/** How many statements of a round have an answer. Admins may know that, never the answers. */
export const answeredIn = (roundId: SQL) =>
  sql<number>`(select count(*) from answers a where a.round_id = ${roundId})`;

/** An organization's rounds, newest first. */
export async function roundSummaries(
  db: DbOrTx,
  organizationId: string,
  roundId?: string,
): Promise<RoundSummary[]> {
  const rows = await db
    .select({ round: rounds, answered: answeredIn(sql`rounds.id`) })
    .from(rounds)
    .where(and(ofOrganization(organizationId), roundId ? eq(rounds.id, roundId) : undefined))
    .orderBy(desc(rounds.number));
  return rows.map(({ round, answered }) => summarize(round, answered));
}

function summarize(round: Round, answered: number): RoundSummary {
  return {
    id: round.id,
    number: round.number,
    status: round.closedAt ? "closed" : "open",
    openedAt: round.openedAt.toISOString(),
    dueOn: round.dueOn,
    closedAt: round.closedAt?.toISOString() ?? null,
    answered,
    total: round.statements.length,
  };
}

export async function roundSummary(db: DbOrTx, round: { id: string; organizationId: string }) {
  return (await roundSummaries(db, round.organizationId, round.id))[0]!;
}

/** The day the round after this one opens. */
const nextRoundDay = (closedAt: Date, everyMonths: number) => addMonths(dayOf(closedAt), everyMonths);

export const roundIsDue = (closedAt: Date | null, everyMonths: number) =>
  closedAt !== null && nextRoundDay(closedAt, everyMonths) <= today();

export async function roundList(
  db: DbOrTx,
  organization: { id: string; state: OrganizationState },
): Promise<RoundList> {
  const list = await roundSummaries(db, organization.id);
  const people = await db.$count(users, eq(users.organizationId, organization.id));
  const closedAt = list[0]?.closedAt;
  if (!closedAt || organization.state !== "active") return { rounds: list, nextRoundOn: null, people };
  const { roundEveryMonths } = await getSettings(db);
  const day = nextRoundDay(new Date(closedAt), roundEveryMonths);
  return { rounds: list, nextRoundOn: day < today() ? today() : day, people };
}

/** A round's statements with the organization's answers. */
export async function questionnaire(
  db: DbOrTx,
  organizationId: string,
  roundId: string,
): Promise<Questionnaire> {
  const [round] = await db
    .select()
    .from(rounds)
    .where(and(eq(rounds.id, roundId), ofOrganization(organizationId)));
  if (!round) throw notFound();
  // Another lead may be saving. Count the answers we actually return.
  const given = await answersOf(db, round.id);
  return {
    round: summarize(round, given.size),
    statements: round.statements,
    answers: Object.fromEntries(given),
  };
}

/** The answers to a round, by statement id. Only ever for its own organization. */
export async function answersOf(db: DbOrTx, roundId: string): Promise<Map<string, Answer>> {
  const rows = await db.select().from(answers).where(eq(answers.roundId, roundId));
  return new Map(
    rows.map(({ statementId, value, applies }) => [statementId, applies ? value : "not_applicable"]),
  );
}

// ---- Opening

async function activeStatements(db: DbOrTx): Promise<Statement[]> {
  const rows = await db
    .select({ id: statements.id, dimension: statements.dimension, text: statements.text })
    .from(statements)
    .where(eq(statements.active, true))
    .orderBy(asc(statements.position), asc(statements.id));
  return DIMENSIONS.flatMap((dimension) => rows.filter((row) => row.dimension === dimension));
}

/** Whoever signed in at least once and wants emails. Locked, so nobody is deleted halfway. */
export function emailRecipients(tx: Tx, organizationId: string, role?: MemberRole) {
  return tx
    .select()
    .from(users)
    .where(
      and(
        eq(users.organizationId, organizationId),
        role && eq(users.role, role),
        isNotNull(users.joinedAt),
        eq(users.emailReminders, true),
      ),
    )
    .orderBy(asc(users.id))
    .for("key share");
}

/** Locks an organization if its membership is active. */
export async function lockActiveOrganization(tx: Tx, organizationId: string) {
  const [row] = await tx
    .select()
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .for("update");
  return row && organizationState(row) === "active" ? row : undefined;
}

/** A lead can open early. The worker skips an organization that is no longer due. */
export function openRound(tx: Tx, organizationId: string, actor: LogActor): Promise<Round>;
export function openRound(tx: Tx, organizationId: string): Promise<Round | undefined>;
export async function openRound(tx: Tx, organizationId: string, actor?: LogActor) {
  const organization = actor
    ? await lockOrganization(tx, organizationId)
    : await lockActiveOrganization(tx, organizationId);
  if (!organization) return;
  const [newest] = await tx
    .select({ number: rounds.number, closedAt: rounds.closedAt })
    .from(rounds)
    .where(ofOrganization(organizationId))
    .orderBy(desc(rounds.number))
    .limit(1);
  if (actor && newest && !newest.closedAt) throw conflict("A round is already open", "round_open");
  const { roundDays, roundEveryMonths } = await getSettings(tx);
  if (!actor && (!newest || !roundIsDue(newest.closedAt, roundEveryMonths))) return;

  const copy = await activeStatements(tx);
  if (copy.length === 0) throw conflict("There are no statements to answer yet", "no_statements");
  const [round] = await tx
    .insert(rounds)
    .values({
      organizationId,
      number: (newest?.number ?? 0) + 1,
      statements: copy,
      dueOn: addDays(today(), roundDays),
    })
    .returning();
  for (const person of await emailRecipients(tx, organizationId, "lead"))
    if (person.id !== actor?.id)
      await sendEmail(
        tx,
        person,
        roundOpenedEmail(person.locale, { ...round!, organization: organization.name }),
      );
  await logRound(tx, "round.opened", round!, organization, actor);
  return round!;
}

const logRound = (
  tx: Tx,
  action: string,
  round: { number: number },
  organization: Organization,
  actor?: LogActor,
) =>
  audit(tx, {
    category: actor ? "member" : "system",
    action,
    actor,
    organization,
    subject: `#${round.number}`,
  });

// ---- Answering

async function lockForAnswers(tx: Tx, lead: Lead, roundId: string): Promise<Round> {
  const round = await lockRound(tx, roundId, lead.organization.id);
  if (round.closedAt) throw conflict("This round is closed", "round_closed");
  return round;
}

/** Saves one of the organization's answers. Leads share them: the last change wins. */
export async function saveAnswer(
  tx: Tx,
  lead: Lead,
  roundId: string,
  { statementId, value }: { statementId: string; value: Answer },
): Promise<SavedAnswer> {
  const round = await lockForAnswers(tx, lead, roundId);
  if (!round.statements.some((statement) => statement.id === statementId))
    throw validationError({ statementId: "This statement is not part of the round" });
  const updatedAt = new Date();
  const saved =
    value === "not_applicable"
      ? { value: null, applies: false, updatedAt }
      : { value, applies: true, updatedAt };
  await tx
    .insert(answers)
    .values({ roundId, statementId, ...saved })
    .onConflictDoUpdate({ target: [answers.roundId, answers.statementId], set: saved });
  return {
    answered: await tx.$count(answers, eq(answers.roundId, roundId)),
    savedAt: updatedAt.toISOString(),
  };
}

/** Closes the round for good, keeps its results and tells everyone else in the organization. */
export async function submitAnswers(tx: Tx, lead: Lead, roundId: string): Promise<RoundSummary> {
  const round = await lockForAnswers(tx, lead, roundId);
  const given = await answersOf(tx, round.id);
  const missing = round.statements.filter((statement) => !given.has(statement.id)).length;
  if (missing > 0) throw validationError({ answers: `${missing} missing` }, "Answer every statement first");
  const results = computeResults(
    round.statements.map(({ id, dimension }) => ({ dimension, value: given.get(id) ?? null })),
  );
  await tx.update(rounds).set({ results, closedAt: new Date() }).where(eq(rounds.id, round.id));
  for (const person of await emailRecipients(tx, round.organizationId))
    if (person.id !== lead.id)
      await sendEmail(
        tx,
        person,
        resultsReadyEmail(person.locale, { number: round.number, organization: lead.organization.name }),
      );
  await logRound(tx, "round.closed", round, lead.organization, lead);
  return roundSummary(tx, round);
}
