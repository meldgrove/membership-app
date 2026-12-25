import { and, desc, eq, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { addDays, today } from "../core/dates";
import { organizationState } from "../core/organization";
import { getSettings } from "../core/settings";
import { getDb, type Tx } from "../db/client";
import { organizations, rounds, users } from "../db/schema";
import { sendEmail } from "../email/enqueue";
import { logger } from "../logger";
import { roundReminderEmail } from "./round-emails";
import { closeOverdue, enoughPeople, lockOpenRound, nextRoundDay, openRound } from "./rounds";

const REMIND_DAYS = 3;

/**
 * Runs a job for one organization after the other, each in its own
 * transaction. One that fails is logged and does not stop the others. The
 * work checks again under a lock, because another worker may have been faster.
 */
async function forEach(
  job: string,
  ids: string[],
  work: (tx: Tx, organizationId: string) => Promise<unknown>,
) {
  for (const organizationId of ids) {
    try {
      await getDb().transaction((tx) => work(tx, organizationId));
    } catch (error) {
      logger.error({ err: error, job, organizationId }, "scheduled job failed for an organization");
    }
  }
}

/** Closes rounds whose last day is over, with results, or extends one too few people answered. */
export async function closeDueRounds() {
  const due = await getDb()
    .select({ id: rounds.organizationId })
    .from(rounds)
    .where(and(isNull(rounds.closedAt), lt(rounds.dueOn, today())));
  await forEach(
    "close-rounds",
    due.map((row) => row.id),
    closeOverdue,
  );
}

/** Opens the next round of every active organization with enough people whose interval has passed. */
export async function openDueRounds() {
  const db = getDb();
  const { roundEveryMonths } = await getSettings(db);
  const newest = await db
    .selectDistinctOn([rounds.organizationId], {
      organization: organizations,
      openedAt: rounds.openedAt,
      closedAt: rounds.closedAt,
    })
    .from(rounds)
    .innerJoin(organizations, eq(organizations.id, rounds.organizationId))
    .orderBy(rounds.organizationId, desc(rounds.number));
  const isDue = (row: { openedAt: Date; closedAt: Date | null }) =>
    row.closedAt !== null && nextRoundDay(row.openedAt, roundEveryMonths) <= today();
  await forEach(
    "open-rounds",
    newest
      .filter((row) => isDue(row) && organizationState(row.organization) === "active")
      .map((row) => row.organization.id),
    async (tx, organizationId) => {
      const organization = await lockActive(tx, organizationId);
      const [latest] = await tx
        .select()
        .from(rounds)
        .where(eq(rounds.organizationId, organizationId))
        .orderBy(desc(rounds.number))
        .limit(1);
      if (organization && latest && isDue(latest) && (await enoughPeople(tx, organizationId)))
        await openRound(tx, organizationId);
    },
  );
}

/** Reminds people who have not submitted, once per round, three days before its last day. */
export async function remindRounds() {
  const soon = and(
    isNull(rounds.closedAt),
    isNull(rounds.remindedAt),
    lte(rounds.dueOn, addDays(today(), REMIND_DAYS)),
  );
  const due = await getDb().select({ id: rounds.organizationId }).from(rounds).where(soon);
  await forEach(
    "remind-rounds",
    due.map((row) => row.id),
    async (tx, organizationId) => {
      const round = await lockOpenRound(tx, organizationId);
      if (!round || round.remindedAt || round.dueOn > addDays(today(), REMIND_DAYS)) return;
      const organization = await lockActive(tx, organizationId);
      if (!organization) return;
      const people = await tx
        .select()
        .from(users)
        .where(
          and(
            eq(users.organizationId, organizationId),
            isNotNull(users.joinedAt),
            eq(users.emailReminders, true),
            sql`not exists (select 1 from submissions s
              where s.user_id = users.id and s.round_id = ${round.id} and s.submitted_at is not null)`,
          ),
        );
      for (const person of people)
        await sendEmail(
          tx,
          person,
          roundReminderEmail(person.locale, { ...round, organization: organization.name }),
        );
      await tx.update(rounds).set({ remindedAt: new Date() }).where(eq(rounds.id, round.id));
    },
  );
}

/** Locks an organization if its membership is active. */
async function lockActive(tx: Tx, organizationId: string) {
  const [row] = await tx
    .select()
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .for("update");
  return row && organizationState(row) === "active" ? row : undefined;
}
