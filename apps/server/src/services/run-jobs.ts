import { and, eq, isNotNull, lte, sql } from "drizzle-orm";
import { today } from "../core/dates";
import { organizationState } from "../core/organization";
import { getDb } from "../db/client";
import { experiments, organizations, runs, users } from "../db/schema";
import { sendEmail } from "../email/enqueue";
import { logger } from "../logger";
import { checkInEmail } from "./run-emails";

/** Emails the owner of a run on its check-in day, once per check-in. */
export async function remindCheckIns() {
  const db = getDb();
  const due = and(
    eq(runs.status, "running"),
    isNotNull(runs.nextCheckInOn),
    lte(runs.nextCheckInOn, today()),
    sql`${runs.remindedFor} is distinct from ${runs.nextCheckInOn}`,
  );
  for (const { id } of await db.select({ id: runs.id }).from(runs).where(due)) {
    try {
      await db.transaction(async (tx) => {
        // Checked again under a lock: another worker may have been faster.
        const [row] = await tx
          .select({ run: runs, title: experiments.title, organization: organizations, owner: users })
          .from(runs)
          .innerJoin(experiments, eq(experiments.id, runs.experimentId))
          .innerJoin(organizations, eq(organizations.id, runs.organizationId))
          .innerJoin(users, eq(users.id, runs.ownerId))
          .where(and(eq(runs.id, id), due, eq(users.emailReminders, true)))
          .for("update", { of: runs });
        if (!row || organizationState(row.organization) !== "active") return;
        await sendEmail(tx, row.owner, checkInEmail(row.owner.locale, { id, title: row.title }));
        await tx.update(runs).set({ remindedFor: row.run.nextCheckInOn }).where(eq(runs.id, id));
      });
    } catch (error) {
      logger.error({ err: error, job: "remind-check-ins", runId: id }, "scheduled job failed for a run");
    }
  }
}
