import { eq, sql } from "drizzle-orm";
import nodemailer, { type Transporter } from "nodemailer";
import { emailSettingsSchema, type EmailSettings } from "@membership/shared/api/admin";
import { config, type Config } from "../config";
import { decrypt, encrypt } from "../core/encryption";
import type { DbOrTx } from "../db/client";
import { settings } from "../db/schema";
import { logger } from "../logger";

/** A connection to a mail server, and the sender it is used with. */
export type Mailer = { transport: Transporter; from: string | { name: string; address: string } };

const KEY = "email";
let transport: Transporter | undefined;

export function smtpUrl({ NODE_ENV, SMTP_URL }: Pick<Config, "NODE_ENV" | "SMTP_URL">): string {
  if (NODE_ENV !== "production") return SMTP_URL;
  // Sign-in codes must never fall back to plaintext if STARTTLS is unavailable.
  const url = new URL(SMTP_URL);
  url.searchParams.set("requireTLS", "true");
  url.searchParams.set("tls.rejectUnauthorized", "true");
  return url.href;
}

/** The mail server of SMTP_URL and MAIL_FROM. */
export const serverMailer = (): Mailer => ({
  transport: (transport ??= nodemailer.createTransport(smtpUrl(config()))),
  from: config().MAIL_FROM,
});

/** The same rules as `smtpUrl`, for a mail server set in the admin app. */
export const appMailer = (email: EmailSettings, NODE_ENV = config().NODE_ENV): Mailer => ({
  transport: nodemailer.createTransport({
    host: email.host,
    port: email.port,
    secure: email.security === "tls",
    requireTLS: NODE_ENV === "production",
    auth: email.user ? { user: email.user, pass: email.password } : undefined,
  }),
  from: { name: email.fromName, address: email.fromEmail },
});

/** What was set in the admin app; `password` is null when it cannot be read any more. */
export async function savedEmailSettings(
  db: DbOrTx,
): Promise<(Omit<EmailSettings, "password"> & { password: string | null }) | null> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY));
  if (!row) return null;
  const email = emailSettingsSchema.omit({ password: true }).parse(row.value);
  return { ...email, password: email.user ? decrypt(String(row.value.password)) : "" };
}

export async function putEmailSettings(db: DbOrTx, email: EmailSettings) {
  const value = { ...email, password: encrypt(email.password) };
  await db
    .insert(settings)
    .values({ key: KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: sql`now()` } });
}

export async function deleteEmailSettings(db: DbOrTx) {
  await db.delete(settings).where(eq(settings.key, KEY));
}

/** Read for every email, so that a change applies at once in every process. */
export async function currentMailer(db: DbOrTx): Promise<Mailer> {
  const saved = await savedEmailSettings(db);
  if (!saved) return serverMailer();
  const { password } = saved;
  if (password !== null) return appMailer({ ...saved, password });
  logger.warn("the saved mail password cannot be read, using SMTP_URL");
  return serverMailer();
}

/** Tests only. */
export function setTransportForTests(value: Transporter | undefined) {
  transport = value;
}
