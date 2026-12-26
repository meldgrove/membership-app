import { and, asc, eq, isNotNull, lt, lte, sql } from "drizzle-orm";
import nodemailer, { type Transporter } from "nodemailer";
import { config, type Config } from "../config";
import { getDb } from "../db/client";
import { emails } from "../db/schema";
import { logger } from "../logger";

/** Minutes to wait after the first, second, … failed attempt; then the email has failed. */
const RETRY_MINUTES = [1, 5, 30, 120];

let transport: Transporter | undefined;

export function smtpUrl({ NODE_ENV, SMTP_URL }: Pick<Config, "NODE_ENV" | "SMTP_URL">): string {
  if (NODE_ENV !== "production") return SMTP_URL;
  // Sign-in codes must never fall back to plaintext if STARTTLS is unavailable.
  const url = new URL(SMTP_URL);
  url.searchParams.set("requireTLS", "true");
  url.searchParams.set("tls.rejectUnauthorized", "true");
  return url.href;
}

const smtp = () => (transport ??= nodemailer.createTransport(smtpUrl(config())));

/** Sends one due email. Returns false when none is due. */
async function deliverNext(): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const [email] = await tx
      .select()
      .from(emails)
      .where(and(eq(emails.status, "queued"), lte(emails.nextAttemptAt, sql`now()`)))
      .orderBy(asc(emails.nextAttemptAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!email) return false;
    const update = (values: Partial<typeof emails.$inferInsert>) =>
      tx.update(emails).set(values).where(eq(emails.id, email.id));
    // The text can hold a sign-in code: keep it no longer than needed.
    const cleared = { text: "", html: "", ...(email.kind === "sign_in_code" ? { subject: "" } : {}) };
    if (email.expiresAt && email.expiresAt <= new Date()) {
      await update({ ...cleared, status: "failed", lastError: "expired before it could be sent" });
      return true;
    }
    const attempts = email.attempts + 1;
    try {
      await smtp().sendMail({
        from: config().MAIL_FROM,
        to: email.recipient,
        subject: email.subject,
        text: email.text,
        html: email.html,
      });
      await update({ ...cleared, status: "sent", attempts, sentAt: new Date(), lastError: null });
    } catch (error) {
      const failure = error as { message?: string; code?: string; responseCode?: number };
      logger.warn({ emailId: email.id, kind: email.kind, attempts, code: failure.code }, "email not sent");
      const minutes = RETRY_MINUTES[attempts - 1];
      const lastError = (failure.message ?? "unknown error").slice(0, 300);
      // 5xx: the server refuses this email for good.
      if (minutes === undefined || (failure.responseCode ?? 0) >= 500) {
        await update({ ...cleared, status: "failed", attempts, lastError });
      } else {
        // Wake up to clear expired codes even when the next retry would be much later.
        const retryAt = new Date(Date.now() + minutes * 60_000);
        const nextAttemptAt = email.expiresAt && email.expiresAt < retryAt ? email.expiresAt : retryAt;
        await update({ attempts, lastError, nextAttemptAt });
      }
    }
    return true;
  });
}

/** Sends every due email. */
export async function deliverDue(signal?: AbortSignal): Promise<number> {
  let handled = 0;
  while (!signal?.aborted && (await deliverNext())) handled += 1;
  return handled;
}

/** Forgets delivered emails after 90 days. */
export async function pruneEmails() {
  await getDb()
    .delete(emails)
    .where(and(isNotNull(emails.sentAt), lt(emails.sentAt, sql`now() - interval '90 days'`)));
}

/** Tests only. */
export function setTransportForTests(value: Transporter | undefined) {
  transport = value;
}
