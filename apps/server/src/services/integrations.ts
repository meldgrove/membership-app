import addressparser from "nodemailer/lib/addressparser";
import type { EmailIntegration, EmailSettings, MailError } from "@membership/shared/api/admin";
import type { Admin } from "../auth/admin";
import { config } from "../config";
import { audit } from "../core/audit";
import type { Db, DbOrTx } from "../db/client";
import {
  appMailer,
  currentMailer,
  deleteEmailSettings,
  putEmailSettings,
  savedEmailSettings,
  serverMailer,
  type Mailer,
} from "../email/mailer";
import { testEmail } from "../email/messages";
import { renderEmail } from "../email/render";
import { AppError } from "../http/errors";
import { logger } from "../logger";

const TEST_TIMEOUT_MS = 20_000;

function serverSettings(): EmailIntegration["server"] {
  const url = new URL(config().SMTP_URL);
  const tls = url.protocol === "smtps:";
  const [sender] = addressparser(config().MAIL_FROM, { flatten: true });
  return {
    host: url.hostname,
    port: Number(url.port) || (tls ? 465 : 587),
    security: tls ? "tls" : "starttls",
    fromName: sender?.name ?? "",
    fromEmail: sender?.address ?? "",
  };
}

export async function getEmailIntegration(db: DbOrTx): Promise<EmailIntegration> {
  const server = serverSettings();
  const saved = await savedEmailSettings(db);
  if (!saved) return { active: "server", server, app: null };
  const { password, ...app } = saved;
  return {
    active: password === null ? "server" : "app",
    server,
    app: { ...app, hasPassword: Boolean(password) },
  };
}

function mailError(error: unknown): MailError {
  const { code, originalCode = "" } = error as { code?: string; originalCode?: string };
  if (code === "EAUTH") return "mail_auth";
  if (code === "ETLS" || /SSL|TLS|CERT|SIGNATURE/.test(originalCode)) return "mail_tls";
  if (code === "EENVELOPE" || code === "EMESSAGE") return "mail_refused";
  return "mail_connection";
}

/** Sends a test email to the admin right away. What the mail server says stays in the log. */
async function test({ transport, from }: Mailer, admin: Admin) {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      transport.sendMail({ from, to: admin.email, ...renderEmail(testEmail(admin.locale), admin.locale) }),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("no answer in time")), TEST_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    const reason = mailError(error);
    const { code, originalCode, responseCode } = error as Record<string, unknown>;
    logger.warn({ reason, code, originalCode, responseCode }, "test email not sent");
    throw new AppError(422, reason, "The test email could not be sent");
  } finally {
    clearTimeout(timer);
  }
}

export const testCurrentEmail = async (db: DbOrTx, admin: Admin) => test(await currentMailer(db), admin);

/**
 * Saves only settings that work: with wrong ones nobody would get a sign-in
 * code any more, and nobody could correct them.
 */
export async function saveEmailIntegration(db: Db, input: EmailSettings, admin: Admin) {
  const saved = await savedEmailSettings(db);
  // Never send the saved password to another server than the one it was entered for.
  const same =
    saved && (["host", "port", "security", "user"] as const).every((field) => saved[field] === input[field]);
  const password = input.user ? input.password || (same && saved.password) || "" : "";
  if (input.user && !password)
    throw new AppError(422, "password_needed", "Enter the password of the mail server");
  const email = { ...input, password };
  await test(appMailer(email), admin);
  await db.transaction(async (tx) => {
    await putEmailSettings(tx, email);
    await audit(tx, {
      category: "security",
      action: "settings.email_updated",
      actor: admin,
      subject: `${email.host}, ${email.fromEmail}`,
    });
  });
}

/** Back to SMTP_URL and MAIL_FROM, if they work. */
export async function resetEmailIntegration(db: Db, admin: Admin) {
  if (!(await savedEmailSettings(db))) return;
  await test(serverMailer(), admin);
  await db.transaction(async (tx) => {
    await deleteEmailSettings(tx);
    await audit(tx, { category: "security", action: "settings.email_reset", actor: admin });
  });
}
