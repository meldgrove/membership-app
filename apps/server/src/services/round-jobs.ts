import { and, desc, eq, isNull, lte } from "drizzle-orm";
import { addDays, today } from "../core/dates";
import { organizationState } from "../core/organization";
import { getSettings } from "../core/settings";
import { getDb, type Tx } from "../db/client";
import { organizations, rounds } from "../db/schema";
import { sendEmail } from "../email/enqueue";
import { logger } from "../logger";
import { roundReminderEmail } from "./round-emails";
import { emailRecipients, lockOpenRound, nextRoundDay, openRound } from "./rounds";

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

/** Opens the next round of every active organization whose interval has passed. */
export async function openDueRounds() {
  const db = getDb();
  const { roundEveryMonths } = await getSettings(db);
  const newest = await db
    .selectDistinctOn([rounds.organizationId], {
      organization: organizations,
      closedAt: rounds.closedAt,
    })
    .from(rounds)
    .innerJoin(organizations, eq(organizations.id, rounds.organizationId))
    .orderBy(rounds.organizationId, desc(rounds.number));
  const isDue = ({ closedAt }: { closedAt: Date | null }) =>
    closedAt !== null && nextRoundDay(closedAt, roundEveryMonths) <= today();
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
      if (organization && latest && isDue(latest)) await openRound(tx, organizationId);
    },
  );
}

/** Reminds the leads of an open round, once, three days before it is due. */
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
      for (const person of await emailRecipients(tx, organizationId, "lead"))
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
