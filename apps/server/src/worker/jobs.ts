import { logger } from "../logger";
import { pruneEmails } from "../email/deliver";
import { refreshInbox } from "../services/inbox";
import { closeDueRounds, openDueRounds, remindRounds } from "../services/round-jobs";
import { remindCheckIns } from "../services/run-jobs";

/** The scheduled jobs, in order. Each must be safe to run at any time and more than once. */
const JOBS: [name: string, run: () => Promise<unknown>][] = [
  ["close-rounds", closeDueRounds],
  ["open-rounds", openDueRounds],
  ["remind-rounds", remindRounds],
  ["remind-check-ins", remindCheckIns],
  ["refresh-inbox", refreshInbox],
  ["prune-emails", pruneEmails],
];

/** Runs every job; one that fails does not stop the others. */
export async function runJobs() {
  for (const [job, run] of JOBS) {
    try {
      await run();
    } catch (error) {
      logger.error({ err: error, job }, "scheduled job failed");
    }
  }
}
