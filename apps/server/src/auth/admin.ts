import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { parseLocalPath } from "@membership/shared/local-path";
import type { AdminRole } from "@membership/shared/roles";
import type { Locale } from "@membership/shared/dimensions";
import { config, isSecure } from "../config";
import { audit } from "../core/audit";
import { getDb } from "../db/client";
import { adminHandoffs, adminSessions, users } from "../db/schema";
import { AppError, forbidden } from "../http/errors";
import type { Person } from "./member";

/*
 * Signing in to the admin app (docs/architecture.md, "Signing in"):
 *
 *  1. The admin app keeps a random state in a cookie and sends the browser to
 *     the membership app, where the person signs in with a passkey.
 *  2. The membership app checks the role and the fresh passkey sign-in, and
 *     sends the browser back with a one-time code bound to that state.
 *  3. The admin app exchanges the code for a session of its own.
 *
 * The two apps share no cookie: a fault in one does not open the other.
 */
const SESSION_HOURS = 12;
const HANDOFF_SECONDS = 60;
const STATE_MINUTES = 15;
export const PASSKEY_FRESH_MINUTES = 10;

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("base64url");
/** `__Host-` ties the cookie to this exact host. Browsers accept it over HTTPS only. */
const cookieName = (name: string) => (isSecure() ? `__Host-${name}` : name);
const SESSION_COOKIE = "membership_admin_session";
const STATE_COOKIE = "membership_admin_state";
const cookieOptions = () => ({ httpOnly: true, secure: isSecure(), sameSite: "Lax" as const, path: "/" });

export type Admin = {
  id: string;
  name: string;
  email: string;
  locale: Locale;
  role: AdminRole;
};

/** Only paths of the admin app itself. */
export function safePath(path: string | undefined): string {
  const url = parseLocalPath(path);
  return url ? url.pathname + url.search : "/";
}

/** Step 1. */
export function startAdminSignIn(c: Context) {
  const state = token();
  setCookie(c, cookieName(STATE_COOKIE), `${state}.${safePath(c.req.query("redirect"))}`, {
    ...cookieOptions(),
    maxAge: STATE_MINUTES * 60,
  });
  return c.redirect(`${config().APP_URL}/admin-sign-in?state=${state}`);
}

/** Step 2, on the membership app. Returns the address that finishes the sign-in. */
export async function createAdminHandoff(person: Person, state: string): Promise<string> {
  if (!person.adminRole) throw forbidden("This account has no access to the admin app");
  const age = Date.now() - person.session.createdAt.getTime();
  if (person.session.method !== "passkey" || age > PASSKEY_FRESH_MINUTES * 60_000)
    throw new AppError(403, "passkey_required", "Confirm with your passkey");
  const code = token();
  const db = getDb();
  await db.delete(adminHandoffs).where(lt(adminHandoffs.expiresAt, sql`now()`));
  await db.transaction(async (tx) => {
    // Keep the role until the code is issued, so removal can revoke it.
    const [user] = await tx
      .select({ role: users.adminRole })
      .from(users)
      .where(eq(users.id, person.id))
      .for("share");
    if (!user?.role) throw forbidden("This account has no access to the admin app");
    await tx.insert(adminHandoffs).values({
      codeHash: hash(code),
      stateHash: hash(state),
      userId: person.id,
      expiresAt: new Date(Date.now() + HANDOFF_SECONDS * 1000),
    });
  });
  return `${config().ADMIN_URL}/api/auth/callback?${new URLSearchParams({ code, state })}`;
}

/** Step 3. */
export async function finishAdminSignIn(c: Context) {
  // "<state>.<path>"; the state has no dot, the path may.
  const [expected = "", ...rest] = (getCookie(c, cookieName(STATE_COOKIE)) ?? "").split(".");
  deleteCookie(c, cookieName(STATE_COOKIE), cookieOptions());
  const state = c.req.query("state") ?? "";
  const failed = () => c.redirect("/sign-in-failed");
  if (!expected || !timingSafeEqual(Buffer.from(hash(expected)), Buffer.from(hash(state)))) return failed();
  const match = and(
    eq(adminHandoffs.codeHash, hash(c.req.query("code") ?? "")),
    eq(adminHandoffs.stateHash, hash(state)),
    gt(adminHandoffs.expiresAt, sql`clock_timestamp()`),
  );
  const session = await getDb().transaction(async (tx) => {
    // Lock the user first, just as removeAdmin does. Revocation then sees
    // either the pending code or the completed session.
    const [row] = await tx
      .select({ user: users })
      .from(users)
      .innerJoin(adminHandoffs, eq(users.id, adminHandoffs.userId))
      .where(match)
      .for("share", { of: users });
    if (!row?.user.adminRole) return null;
    // Only one callback may consume the code.
    const [used] = await tx.delete(adminHandoffs).where(match).returning();
    if (!used) return null;
    const value = token();
    await tx.delete(adminSessions).where(lt(adminSessions.expiresAt, sql`now()`));
    await tx.insert(adminSessions).values({
      tokenHash: hash(value),
      userId: row.user.id,
      expiresAt: new Date(Date.now() + SESSION_HOURS * 3_600_000),
    });
    await audit(tx, { category: "security", action: "sign_in.admin", actor: row.user });
    return value;
  });
  if (!session) return failed();
  setCookie(c, cookieName(SESSION_COOKIE), session, { ...cookieOptions(), maxAge: SESSION_HOURS * 3600 });
  return c.redirect(safePath(rest.join(".")));
}

/** Reads the role on every request, so removing an admin applies at once. */
export async function resolveAdmin(c: Context): Promise<Admin | null> {
  const session = getCookie(c, cookieName(SESSION_COOKIE));
  if (!session) return null;
  const [row] = await getDb()
    .select({ user: users })
    .from(adminSessions)
    .innerJoin(users, eq(users.id, adminSessions.userId))
    .where(and(eq(adminSessions.tokenHash, hash(session)), gt(adminSessions.expiresAt, sql`now()`)));
  if (!row?.user.adminRole) return null;
  const { id, name, email, locale, adminRole } = row.user;
  return { id, name, email, locale, role: adminRole };
}

export async function signOutAdmin(c: Context) {
  const session = getCookie(c, cookieName(SESSION_COOKIE));
  if (session)
    await getDb()
      .delete(adminSessions)
      .where(eq(adminSessions.tokenHash, hash(session)));
  deleteCookie(c, cookieName(SESSION_COOKIE), cookieOptions());
  return c.json({ ok: true });
}
