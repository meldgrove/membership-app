import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
} from "@simplewebauthn/server";
import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { BACKUP_CODES, needsBackupCode, type passkeyAnswerSchema } from "@membership/shared/api/member";
import { config } from "../config";
import { audit } from "../core/audit";
import { getDb, type DbOrTx } from "../db/client";
import { backupCodes, passkeys, sessionChecks, sessions, users } from "../db/schema";
import { confirmationCodeEmail } from "../email/messages";
import { AppError, forbidden, notFound } from "../http/errors";
import { logger } from "../logger";
import { CODE_MINUTES, mailCode } from "./code-email";
import type { Person } from "./member";

/*
 * Every change to the passkeys or backup codes needs a proof that it is the
 * person, given inside the app (docs/architecture.md, "Changing passkeys").
 * The proof belongs to one session and allows one change.
 */
const CONFIRMED_MINUTES = 5;
const CHALLENGE_MINUTES = 5;
const CODE_ATTEMPTS = 3;
/** Without 0, 1, i, l and o, which look alike. 16 of them hold 79 bits. */
const BACKUP_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const BACKUP_LENGTH = 16;

type PasskeyAnswer = z.infer<typeof passkeyAnswerSchema>;
type Check = typeof sessionChecks.$inferInsert;

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const hashCode = (sessionId: string, code: string) =>
  createHmac("sha256", config().AUTH_SECRET).update(`${sessionId}:${code}`).digest("hex");
const hashBackupCode = (code: string) => createHash("sha256").update(code).digest("hex");
const countPasskeys = (db: DbOrTx, userId: string) => db.$count(passkeys, eq(passkeys.userId, userId));

async function saveCheck(db: DbOrTx, sessionId: string, values: Omit<Check, "sessionId">) {
  await db
    .insert(sessionChecks)
    .values({ sessionId, ...values })
    .onConflictDoUpdate({ target: sessionChecks.sessionId, set: values });
}

/** What the browser needs to ask for one of the person's passkeys, or for a certain one. */
export async function passkeyChallenge(person: Person, passkeyId?: string) {
  const keys = await getDb()
    .select()
    .from(passkeys)
    .where(and(eq(passkeys.userId, person.id), passkeyId ? eq(passkeys.id, passkeyId) : undefined));
  if (keys.length === 0) throw notFound();
  const options = await generateAuthenticationOptions({
    rpID: new URL(config().APP_URL).hostname,
    userVerification: "required",
    allowCredentials: keys.map((key) => ({
      id: key.credentialID,
      transports: (key.transports || undefined)?.split(",") as AuthenticatorTransportFuture[] | undefined,
    })),
  });
  await saveCheck(getDb(), person.session.id, {
    challenge: options.challenge,
    challengeExpiresAt: inMinutes(CHALLENGE_MINUTES),
  });
  return options;
}

/** Checks the browser's answer to `passkeyChallenge`. Changes nothing about the session. */
export async function verifyPasskey(person: Person, answer: PasskeyAnswer, passkeyId?: string) {
  const db = getDb();
  const failed = () => new AppError(403, "passkey_failed", "This passkey did not work");
  const [key] = await db
    .select()
    .from(passkeys)
    .where(
      and(
        eq(passkeys.userId, person.id),
        eq(passkeys.credentialID, answer.id),
        passkeyId ? eq(passkeys.id, passkeyId) : undefined,
      ),
    );
  if (!key) throw failed();
  const result = await verifyAuthenticationResponse({
    response: answer as unknown as AuthenticationResponseJSON,
    expectedOrigin: config().APP_URL,
    expectedRPID: new URL(config().APP_URL).hostname,
    requireUserVerification: true,
    credential: {
      id: key.credentialID,
      publicKey: new Uint8Array(Buffer.from(key.publicKey, "base64")),
      counter: key.counter,
    },
    // Each challenge counts once, even when two answers arrive together.
    expectedChallenge: async (challenge) => {
      const taken = await db
        .update(sessionChecks)
        .set({ challenge: null })
        .where(
          and(
            eq(sessionChecks.sessionId, person.session.id),
            eq(sessionChecks.challenge, challenge),
            gt(sessionChecks.challengeExpiresAt, sql`now()`),
          ),
        )
        .returning({ id: sessionChecks.sessionId });
      return taken.length > 0;
    },
  }).catch((error: unknown) => {
    // The library throws for a malformed or wrong answer, the driver when the database fails.
    if (error instanceof Error && "query" in error) throw error;
    logger.info({ userId: person.id }, "a passkey check failed");
    return null;
  });
  if (!result?.verified) throw failed();
  await db
    .update(passkeys)
    .set({ counter: result.authenticationInfo.newCounter })
    .where(eq(passkeys.id, key.id));
}

export async function confirmWithPasskey(person: Person, answer: PasskeyAnswer) {
  await verifyPasskey(person, answer);
  await saveCheck(getDb(), person.session.id, {
    confirmedWith: "passkey",
    confirmedUntil: inMinutes(CONFIRMED_MINUTES),
  });
}

/** Sends a code to the person's address. A new one replaces the one before. */
export async function sendConfirmationCode(person: Person) {
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  await getDb().transaction(async (tx) => {
    if (!(await mailCode(tx, person, confirmationCodeEmail(person.locale, code))))
      throw new AppError(429, "too_many", "Too many codes in the last hour");
    await saveCheck(tx, person.session.id, {
      codeHash: hashCode(person.session.id, code),
      codeAttempts: 0,
      codeExpiresAt: inMinutes(CODE_MINUTES),
    });
  });
}

/** Confirms with the code by email; admins who have a passkey add one of their backup codes. */
export async function confirmWithCode(person: Person, input: { code: string; backupCode?: string }) {
  const sessionId = person.session.id;
  // Returns the error instead of throwing it: a wrong try has to count.
  const error = await getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(sessionChecks)
      .set({ codeAttempts: sql`${sessionChecks.codeAttempts} + 1` })
      .where(
        and(
          eq(sessionChecks.sessionId, sessionId),
          gt(sessionChecks.codeExpiresAt, sql`now()`),
          lt(sessionChecks.codeAttempts, CODE_ATTEMPTS),
        ),
      )
      .returning();
    if (!row?.codeHash) return "code_used_up";
    const last = row.codeAttempts >= CODE_ATTEMPTS;
    if (!timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(hashCode(sessionId, input.code))))
      return last ? "code_used_up" : "code_wrong";
    const strict = needsBackupCode({ ...person, passkeys: await countPasskeys(tx, person.id) });
    if (strict) {
      const used = await tx
        .delete(backupCodes)
        .where(
          and(
            eq(backupCodes.userId, person.id),
            eq(backupCodes.codeHash, hashBackupCode(input.backupCode ?? "")),
          ),
        )
        .returning();
      if (used.length === 0) return last ? "code_used_up" : "backup_code_wrong";
      await audit(tx, {
        category: "security",
        action: "backup_codes.used",
        actor: person,
        organization: person.organization,
      });
    }
    await saveCheck(tx, sessionId, {
      codeHash: null,
      codeExpiresAt: null,
      confirmedWith: strict ? "backup_code" : "email",
      confirmedUntil: inMinutes(CONFIRMED_MINUTES),
    });
    return null;
  });
  if (error) throw new AppError(403, error, "This code is not valid");
}

/**
 * Whether this session may change the passkeys or backup codes now. `use` spends
 * the confirmation. Whoever has no passkey yet and has just signed in has already
 * proven the same thing: they can create the first one right away.
 */
export async function hasConfirmed(sessionId: string, { use }: { use: boolean }): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ createdAt: sessions.createdAt, adminRole: users.adminRole, userId: users.id })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, sessionId));
  if (!row) return false;
  const count = await countPasskeys(db, row.userId);
  const valid = and(
    eq(sessionChecks.sessionId, sessionId),
    gt(sessionChecks.confirmedUntil, sql`now()`),
    // Whoever reads an admin's mailbox must not be able to swap their passkey.
    needsBackupCode({ adminRole: row.adminRole, passkeys: count })
      ? inArray(sessionChecks.confirmedWith, ["passkey", "backup_code"])
      : undefined,
  );
  const found = use
    ? await db.update(sessionChecks).set({ confirmedUntil: null }).where(valid).returning()
    : await db.select().from(sessionChecks).where(valid);
  if (found.length > 0) return true;
  return count === 0 && Date.now() - row.createdAt.getTime() < CODE_MINUTES * 60_000;
}

/** Replaces the person's backup codes and returns the new ones: the only time anyone sees them. */
export async function createBackupCodes(person: Person): Promise<string[]> {
  if (!needsBackupCode({ ...person, passkeys: await countPasskeys(getDb(), person.id) }))
    throw forbidden("Backup codes are for admins with a passkey");
  if (!(await hasConfirmed(person.session.id, { use: true })))
    throw new AppError(403, "confirmation_required", "Confirm first that it is you");
  const codes = Array.from({ length: BACKUP_CODES }, () =>
    Array.from({ length: BACKUP_LENGTH }, () => BACKUP_ALPHABET[randomInt(BACKUP_ALPHABET.length)]).join(""),
  );
  await getDb().transaction(async (tx) => {
    // One set at a time, also when two requests arrive together.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, person.id)).for("update");
    await tx.delete(backupCodes).where(eq(backupCodes.userId, person.id));
    await tx
      .insert(backupCodes)
      .values(codes.map((code) => ({ userId: person.id, codeHash: hashBackupCode(code) })));
    await audit(tx, {
      category: "security",
      action: "backup_codes.created",
      actor: person,
      organization: person.organization,
    });
  });
  return codes.map((code) => code.match(/.{4}/g)!.join("-"));
}
