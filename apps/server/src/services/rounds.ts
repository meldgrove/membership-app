import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { DIMENSIONS } from "@membership/shared/dimensions";
import { computeResults, MIN_RESPONDENTS, type RoundResults } from "@membership/shared/scoring";
import type { OrganizationState, RoundList, RoundSummary, Statement } from "@membership/shared/api/member";
import { audit, type LogActor } from "../core/audit";
import { addDays, addMonths, dayOf, today } from "../core/dates";
import { getSettings } from "../core/settings";
import type { DbOrTx, Tx } from "../db/client";
import { answers, organizations, rounds, statements, submissions, users } from "../db/schema";
import { sendEmail } from "../email/enqueue";
import { conflict, notFound, validationError } from "../http/errors";
import { lockOrganization } from "./people";
import { resultsReadyEmail, roundOpenedEmail } from "./round-emails";

export type Round = typeof rounds.$inferSelect;
type Organization = { id: string; name: string };
type Participant = LogActor & { organization: Organization };

const ofOrganization = (organizationId: string) => eq(rounds.organizationId, organizationId);

/**
 * Locks a round, so that saving, submitting and closing happen one after
 * another. Locks are always taken in the order round, organization, people,
 * submissions; otherwise two changes could wait for each other forever.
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

/** The organization's open round, locked: also for changes that may complete it, such as removing someone. */
export async function lockOpenRound(tx: Tx, organizationId: string): Promise<Round | undefined> {
  const [round] = await tx
    .select()
    .from(rounds)
    .where(and(ofOrganization(organizationId), isNull(rounds.closedAt)))
    .for("update");
  return round;
}

// ---- Reading

/** Rounds as one person sees them, newest first. */
export async function roundSummaries(
  db: DbOrTx,
  person: { id: string; organizationId: string },
  roundId?: string,
): Promise<RoundSummary[]> {
  const rows = await db
    .select({
      round: rounds,
      submitted: sql<number>`(select count(*) from submissions s
        where s.round_id = rounds.id and s.submitted_at is not null)`,
      people: sql<number>`(select count(*) from users u where u.organization_id = rounds.organization_id)`,
      mine: { id: submissions.id, submittedAt: submissions.submittedAt },
    })
    .from(rounds)
    .leftJoin(submissions, and(eq(submissions.roundId, rounds.id), eq(submissions.userId, person.id)))
    .where(and(ofOrganization(person.organizationId), roundId ? eq(rounds.id, roundId) : undefined))
    .orderBy(desc(rounds.number));
  return rows.map(({ round, submitted, people, mine }) => ({
    id: round.id,
    number: round.number,
    status: round.closedAt ? "closed" : "open",
    openedAt: round.openedAt.toISOString(),
    dueOn: round.dueOn,
    closedAt: round.closedAt?.toISOString() ?? null,
    // A closed round keeps its numbers when people leave.
    respondents: round.results?.respondents ?? submitted,
    invited: round.invited ?? people,
    mine: !mine ? "none" : mine.submittedAt ? "submitted" : "draft",
  }));
}

async function summaryOf(db: DbOrTx, round: { id: string; organizationId: string }, personId: string) {
  const [summary] = await roundSummaries(
    db,
    { id: personId, organizationId: round.organizationId },
    round.id,
  );
  return summary!;
}

/** The day the round after this one opens. */
export const nextRoundDay = (openedAt: Date, everyMonths: number) => addMonths(dayOf(openedAt), everyMonths);

export async function roundList(
  db: DbOrTx,
  personId: string,
  organization: { id: string; state: OrganizationState },
): Promise<RoundList> {
  const list = await roundSummaries(db, { id: personId, organizationId: organization.id });
  const people = await db.$count(users, eq(users.organizationId, organization.id));
  const newest = list[0];
  if (newest?.status !== "closed" || organization.state !== "active" || people < MIN_RESPONDENTS)
    return { rounds: list, nextRoundOn: null, people };
  const { roundEveryMonths } = await getSettings(db);
  const day = nextRoundDay(new Date(newest.openedAt), roundEveryMonths);
  return { rounds: list, nextRoundOn: day < today() ? today() : day, people };
}

/** A round's statements with the person's own answers. */
export async function questionnaire(
  db: DbOrTx,
  person: { id: string; organizationId: string },
  roundId: string,
) {
  const [round] = await db
    .select()
    .from(rounds)
    .where(and(eq(rounds.id, roundId), ofOrganization(person.organizationId)));
  if (!round) throw notFound();
  const own = await ownAnswers(db, round.id, person.id);
  return {
    round: await summaryOf(db, round, person.id),
    statements: round.statements,
    answers: Object.fromEntries(own.answers.map((answer) => [answer.statementId, answer.value])),
    submittedAt: own.submittedAt?.toISOString() ?? null,
  };
}

/** What one person answered. Only ever for that person. */
export async function ownAnswers(db: DbOrTx, roundId: string, personId: string) {
  const rows = await db
    .select({
      submittedAt: submissions.submittedAt,
      statementId: answers.statementId,
      value: answers.value,
    })
    .from(submissions)
    .leftJoin(answers, eq(answers.submissionId, submissions.id))
    .where(and(eq(submissions.roundId, roundId), eq(submissions.userId, personId)));
  return {
    submittedAt: rows[0]?.submittedAt ?? null,
    answers: rows.flatMap(({ statementId, value }) => (statementId ? [{ statementId, value }] : [])),
  };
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

/** Members who signed in at least once and want emails. Locked, so nobody is deleted halfway. */
function emailRecipients(tx: Tx, organizationId: string) {
  return tx
    .select()
    .from(users)
    .where(
      and(
        eq(users.organizationId, organizationId),
        isNotNull(users.joinedAt),
        eq(users.emailReminders, true),
      ),
    )
    .orderBy(asc(users.id))
    .for("key share");
}

/** Whether enough people belong to the organization, invited people included, for a round to close one day. */
export const enoughPeople = async (db: DbOrTx, organizationId: string) =>
  (await db.$count(users, eq(users.organizationId, organizationId))) >= MIN_RESPONDENTS;

/** Opens a round. Without `actor`, the app did it. */
export async function openRound(tx: Tx, organizationId: string, actor?: LogActor): Promise<Round> {
  const organization = await lockOrganization(tx, organizationId);
  const [newest] = await tx
    .select()
    .from(rounds)
    .where(ofOrganization(organizationId))
    .orderBy(desc(rounds.number))
    .limit(1);
  if (newest && !newest.closedAt) throw conflict("A round is already open", "round_open");
  if (!(await enoughPeople(tx, organizationId)))
    throw conflict(`A round needs at least ${MIN_RESPONDENTS} people`, "too_few_people");
  const copy = await activeStatements(tx);
  if (copy.length === 0) throw conflict("There are no statements to answer yet", "no_statements");
  const { roundDays } = await getSettings(tx);
  const [round] = await tx
    .insert(rounds)
    .values({
      organizationId,
      number: (newest?.number ?? 0) + 1,
      statements: copy,
      dueOn: addDays(today(), roundDays),
    })
    .returning();
  for (const person of await emailRecipients(tx, organizationId))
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

/** Locks the open round and the person, and finds or starts the person's submission. */
async function lockForAnswers(tx: Tx, person: Participant, roundId: string) {
  const round = await lockRound(tx, roundId, person.organization.id);
  if (round.closedAt) throw conflict("This round is closed", "round_closed");
  const [present] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, person.id), eq(users.organizationId, round.organizationId)))
    .for("key share");
  if (!present) throw notFound();
  await tx.insert(submissions).values({ roundId, userId: person.id }).onConflictDoNothing();
  const [submission] = await tx
    .select()
    .from(submissions)
    .where(and(eq(submissions.roundId, roundId), eq(submissions.userId, person.id)));
  if (submission!.submittedAt) throw conflict("You have already submitted your answers", "already_submitted");
  return { round, submission: submission! };
}

export async function saveAnswer(
  tx: Tx,
  person: Participant,
  roundId: string,
  answer: { statementId: string; value: number | null },
) {
  const { round, submission } = await lockForAnswers(tx, person, roundId);
  if (!round.statements.some((statement) => statement.id === answer.statementId))
    throw validationError({ statementId: "This statement is not part of the round" });
  const savedAt = new Date();
  await tx
    .insert(answers)
    .values({ submissionId: submission.id, ...answer, updatedAt: savedAt })
    .onConflictDoUpdate({
      target: [answers.submissionId, answers.statementId],
      set: { value: answer.value, updatedAt: savedAt },
    });
  return {
    answered: await tx.$count(answers, eq(answers.submissionId, submission.id)),
    savedAt: savedAt.toISOString(),
  };
}

/** Submits the person's answers for good, and closes the round if they were the last. */
export async function submitAnswers(tx: Tx, person: Participant, roundId: string): Promise<RoundSummary> {
  const { round, submission } = await lockForAnswers(tx, person, roundId);
  const answered = await tx.$count(answers, eq(answers.submissionId, submission.id));
  const missing = round.statements.length - answered;
  if (missing > 0) throw validationError({ answers: `${missing} missing` }, "Answer every statement first");
  await tx.update(submissions).set({ submittedAt: new Date() }).where(eq(submissions.id, submission.id));
  await audit(tx, {
    category: "member",
    action: "answers.submitted",
    actor: person,
    organization: person.organization,
    subject: `#${round.number}`,
  });
  await closeIfComplete(tx, round);
  return summaryOf(tx, round, person.id);
}

// ---- Closing

/** Closes a locked round once nobody is left to ask, invited people included, and enough answered. */
export async function closeIfComplete(tx: Tx, round: Round) {
  const [outstanding] = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.organizationId, round.organizationId),
        sql`not exists (select 1 from submissions s
          where s.user_id = users.id and s.round_id = ${round.id} and s.submitted_at is not null)`,
      ),
    )
    .limit(1);
  if (!outstanding && (await enoughAnswers(tx, round.id))) await closeRound(tx, round);
}

export const submittedCount = (db: DbOrTx, roundId: string) =>
  db.$count(submissions, and(eq(submissions.roundId, roundId), isNotNull(submissions.submittedAt)));

const enoughAnswers = async (db: DbOrTx, roundId: string) =>
  (await submittedCount(db, roundId)) >= MIN_RESPONDENTS;

/** Computes and keeps the results of a locked round. Drafts never count and are deleted. */
async function closeRound(tx: Tx, round: Round, actor?: LogActor) {
  const recipients = await emailRecipients(tx, round.organizationId);
  const [organization] = await tx
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, round.organizationId));
  const people = await tx.$count(users, eq(users.organizationId, round.organizationId));
  const results = await submittedResults(tx, round);
  await tx
    .update(rounds)
    .set({ results, closedAt: new Date(), invited: Math.max(people, results.respondents) })
    .where(eq(rounds.id, round.id));
  await tx.delete(submissions).where(and(eq(submissions.roundId, round.id), isNull(submissions.submittedAt)));
  for (const person of recipients)
    await sendEmail(
      tx,
      person,
      resultsReadyEmail(person.locale, { number: round.number, organization: organization!.name }),
    );
  await logRound(tx, "round.closed", round, organization!, actor);
}

async function submittedResults(tx: Tx, round: Round): Promise<RoundResults> {
  const dimensionOf = new Map(round.statements.map((statement) => [statement.id, statement.dimension]));
  const rows = await tx
    .select({ statementId: answers.statementId, value: answers.value })
    .from(answers)
    .innerJoin(submissions, eq(submissions.id, answers.submissionId))
    .where(and(eq(submissions.roundId, round.id), isNotNull(submissions.submittedAt)));
  return computeResults(
    rows.map((row) => ({ ...row, dimension: dimensionOf.get(row.statementId)! })),
    await submittedCount(tx, round.id),
  );
}

/** A lead closes the round before its last day. */
export async function closeEarly(tx: Tx, lead: Participant, roundId: string): Promise<RoundSummary> {
  const round = await lockRound(tx, roundId, lead.organization.id);
  if (round.closedAt) throw conflict("This round is closed", "round_closed");
  if (!(await enoughAnswers(tx, round.id)))
    throw conflict(`Results need answers from at least ${MIN_RESPONDENTS} people`, "too_few_answers");
  await closeRound(tx, round, lead);
  return summaryOf(tx, round, lead.id);
}

/** Closes a round whose last day is over, or gives more time when too few people submitted. */
export async function closeOverdue(tx: Tx, organizationId: string) {
  const round = await lockOpenRound(tx, organizationId);
  if (!round || round.dueOn >= today()) return;
  if (await enoughAnswers(tx, round.id)) return closeRound(tx, round);
  const { roundDays } = await getSettings(tx);
  await tx
    .update(rounds)
    .set({ dueOn: addDays(round.dueOn, roundDays), remindedAt: null })
    .where(eq(rounds.id, round.id));
}
