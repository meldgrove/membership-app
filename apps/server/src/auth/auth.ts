import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { and, eq, isNull, sql } from "drizzle-orm";
import { MAX_PASSKEYS } from "@membership/shared/api/member";
import type { LogAction } from "@membership/shared/log-actions";
import { config, isSecure } from "../config";
import { getDb } from "../db/client";
import {
  accounts,
  authRateLimits,
  organizations,
  passkeys,
  sessions,
  users,
  verifications,
} from "../db/schema";
import { audit } from "../core/audit";
import { signInCodeEmail } from "../email/messages";
import { CLIENT_IP_HEADER } from "../http/client-ip";
import { logger } from "../logger";
import { CODE_MINUTES, mailCode } from "./code-email";
import { hasConfirmed } from "./confirmation";

/** Signing in with a passkey, or proving a new one that begins a session. */
const PASSKEY_PATHS = new Set(["/passkey/verify-authentication", "/passkey/verify-registration"]);
const PASSKEY_ADDING = new Set(["/passkey/generate-register-options", "/passkey/verify-registration"]);
/** Changes to a person's passkeys. */
const PASSKEY_CHANGES = new Set([...PASSKEY_ADDING, "/passkey/update-passkey", "/passkey/delete-passkey"]);
const LOGGED_CHANGES: Record<string, LogAction> = {
  "/passkey/verify-registration": "passkey.added",
  "/passkey/delete-passkey": "passkey.removed",
};

/** The authentication endpoints that the membership app serves; all others answer 404. */
export const AUTH_ROUTES: [method: "GET" | "POST", path: string][] = [
  ["POST", "/email-otp/send-verification-otp"],
  ["POST", "/sign-in/email-otp"],
  ["POST", "/sign-out"],
  ["GET", "/passkey/generate-authenticate-options"],
  ["POST", "/passkey/verify-authentication"],
  ["GET", "/passkey/generate-register-options"],
  ["POST", "/passkey/verify-registration"],
  ["GET", "/passkey/list-user-passkeys"],
  ["POST", "/passkey/update-passkey"],
  ["POST", "/passkey/delete-passkey"],
];

async function sendCode(email: string, code: string) {
  const db = getDb();
  const [user] = await db
    .select({ id: users.id, email: users.email, locale: users.locale })
    .from(users)
    .where(eq(users.email, email));
  if (user) await mailCode(db, user, signInCodeEmail(user.locale, code));
}

/** Sign-in with a code by email or a passkey. Accounts come from invitations only. */
function createAuth() {
  const settings = config();
  return betterAuth({
    appName: settings.APP_NAME,
    baseURL: settings.APP_URL,
    basePath: "/api/auth",
    secret: settings.AUTH_SECRET,
    trustedOrigins: [settings.APP_URL],
    // Let the app handle unexpected failures before the library logs them.
    onAPIError: { throw: true },
    // Messages of the library can contain codes and query values.
    logger: { log: (level) => logger[level]("authentication library reported a problem") },
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
        passkey: passkeys,
        rateLimit: authRateLimits,
      },
    }),
    advanced: {
      database: { generateId: "uuid" },
      cookiePrefix: "membership",
      useSecureCookies: isSecure(),
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    emailAndPassword: { enabled: false },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      // The library would refuse new passkeys in sessions older than a day. `hasConfirmed` is stricter.
      freshAge: 0,
      cookieCache: { enabled: false },
      additionalFields: { method: { type: "string", required: false, input: false } },
    },
    account: { accountLinking: { enabled: false } },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      // Colleagues in one office share an address and sign in together.
      customRules: {
        "/email-otp/send-verification-otp": { window: 60, max: 10 },
        "/sign-in/email-otp": { window: 60, max: 20 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/email-otp/send-verification-otp") {
          if ((ctx.body as { type?: unknown } | undefined)?.type !== "sign-in")
            throw new APIError("BAD_REQUEST", { message: "Only sign-in codes are available" });
        }
        if (PASSKEY_CHANGES.has(ctx.path)) {
          const session = await getSessionFromCtx(ctx);
          if (!session) return;
          if (
            PASSKEY_ADDING.has(ctx.path) &&
            (await getDb().$count(passkeys, eq(passkeys.userId, session.user.id))) >= MAX_PASSKEYS
          )
            throw new APIError("CONFLICT", {
              code: "TOO_MANY_PASSKEYS",
              message: `An account can have ${MAX_PASSKEYS} passkeys`,
            });
          // Adding one takes two requests; the second uses the confirmation up.
          const use = ctx.path !== "/passkey/generate-register-options";
          if (!(await hasConfirmed(session.session.id, { use })))
            throw new APIError("FORBIDDEN", {
              code: "CONFIRMATION_REQUIRED",
              message: "Confirm first that it is you",
            });
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const action = LOGGED_CHANGES[ctx.path];
        if (!action || ctx.context.returned instanceof Error) return;
        const session = await getSessionFromCtx(ctx);
        if (!session) return;
        await audit(getDb(), { category: "security", action, actor: session.user }).catch((error: unknown) =>
          logger.error({ err: error }, "could not record a change of passkeys"),
        );
      }),
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: CODE_MINUTES * 60,
        allowedAttempts: 3,
        storeOTP: "hashed",
        disableSignUp: true,
        sendVerificationOTP: async ({ email, otp }) => sendCode(email, otp),
      }),
      passkey({
        rpID: new URL(settings.APP_URL).hostname,
        rpName: settings.APP_NAME,
        origin: settings.APP_URL,
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      }),
    ],
    databaseHooks: {
      session: {
        create: {
          before: async (session, context) => {
            const [user] = await getDb()
              .select({ organizationId: users.organizationId, adminRole: users.adminRole })
              .from(users)
              .where(eq(users.id, session.userId));
            if (!user || (!user.organizationId && !user.adminRole)) return false;
            const method = PASSKEY_PATHS.has(context?.path ?? "") ? "passkey" : "email";
            return { data: { ...session, method } };
          },
          after: async (session, context) => {
            await recordSignIn(session.userId, PASSKEY_PATHS.has(context?.path ?? "")).catch(
              (error: unknown) => logger.error({ err: error }, "could not record a sign-in"),
            );
          },
        },
      },
    },
  });
}

async function recordSignIn(userId: string, withPasskey: boolean) {
  await getDb().transaction(async (tx) => {
    const joined = await tx
      .update(users)
      .set({ joinedAt: sql`now()` })
      .where(and(eq(users.id, userId), isNull(users.joinedAt)))
      .returning({ id: users.id });
    const [user] = await tx
      .update(users)
      .set({ lastSignInAt: sql`now()` })
      .where(eq(users.id, userId))
      .returning();
    if (!user) return;
    const [organization] = user.organizationId
      ? await tx
          .select({ id: organizations.id, name: organizations.name })
          .from(organizations)
          .where(eq(organizations.id, user.organizationId))
      : [];
    if (joined.length > 0 && organization)
      await audit(tx, { category: "member", action: "member.joined", actor: user, organization });
    await audit(tx, {
      category: "security",
      action: withPasskey ? "sign_in.passkey" : "sign_in.email",
      actor: user,
      organization,
    });
  });
}

export type Auth = ReturnType<typeof createAuth>;
let instance: Auth | undefined;

/** The authentication library (created on first use, after the settings load). */
export function auth(): Auth {
  instance ??= createAuth();
  return instance;
}
