import { and, eq, gt, sql } from "drizzle-orm";
import type { Locale } from "@membership/shared/dimensions";
import type { DbOrTx } from "../db/client";
import { emails } from "../db/schema";
import { sendEmail } from "../email/enqueue";
import type { EmailContent } from "../email/render";
import { logger } from "../logger";

export const CODE_MINUTES = 10;
const CODES_PER_HOUR = 10;

/** Queues an email with a code. Returns false when the person has had too many in the last hour. */
export async function mailCode(
  db: DbOrTx,
  user: { id: string; email: string; locale: Locale },
  email: EmailContent & { kind: string },
): Promise<boolean> {
  const recent = await db.$count(
    emails,
    and(
      eq(emails.userId, user.id),
      eq(emails.kind, "sign_in_code"),
      gt(emails.createdAt, sql`now() - interval '1 hour'`),
    ),
  );
  if (recent >= CODES_PER_HOUR) {
    logger.warn({ userId: user.id }, "too many sign-in codes; not sent");
    return false;
  }
  await sendEmail(db, user, { ...email, expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) });
  return true;
}
