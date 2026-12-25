import { sql } from "drizzle-orm";
import type { DbOrTx } from "../db/client";
import { emails } from "../db/schema";
import { renderEmail, type EmailContent } from "./render";

/** The channel the worker listens on; an email row raises it at commit. */
export const EMAIL_CHANNEL = "membership_emails";

/** Queues an email. The worker sends it once the transaction has committed. */
export async function sendEmail(
  db: DbOrTx,
  to: { id: string | null; email: string; locale: "de" | "en" },
  email: EmailContent & { kind: string; expiresAt?: Date },
) {
  await db.insert(emails).values({
    kind: email.kind,
    userId: to.id,
    recipient: to.email,
    expiresAt: email.expiresAt ?? null,
    ...renderEmail(email, to.locale),
  });
  await db.execute(sql`select pg_notify(${EMAIL_CHANNEL}, '')`);
}
