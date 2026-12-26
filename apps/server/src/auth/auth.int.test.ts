import { desc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "../db/client";
import { adminSessions, auditLog, emails, passkeys, users } from "../db/schema";
import {
  admin,
  adminCookie,
  createOrganization,
  createUser,
  member,
  memberCookie,
  resetDatabase,
} from "../test/helpers";
import { AUTH_ROUTES } from "./auth";

beforeEach(resetDatabase);

const cookieOf = (headers: Headers) =>
  headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

async function codeFor(email: string) {
  const sent = await member("POST", "/api/auth/email-otp/send-verification-otp", {
    body: { email, type: "sign-in" },
  });
  expect(sent.status).toBe(200);
  const [mail] = await getDb().select().from(emails).orderBy(desc(emails.createdAt)).limit(1);
  return mail?.text.match(/^\d{6}$/m)?.[0];
}

describe("sign-in with a code by email", () => {
  it("accepts an invitation with the first sign-in", async () => {
    const organization = await createOrganization();
    const user = await createUser({ organizationId: organization.id, joinedAt: null, emailVerified: false });
    const otp = await codeFor(user.email);
    const signedIn = await member("POST", "/api/auth/sign-in/email-otp", {
      body: { email: user.email, otp },
    });
    expect(signedIn.status).toBe(200);
    const me = await member("GET", "/api/v1/me", { cookie: cookieOf(signedIn.headers) });
    expect(me.body).toMatchObject({
      email: user.email,
      signedInWith: "email",
      organization: { state: "active" },
    });
    const [row] = await getDb().select().from(users).where(eq(users.id, user.id));
    expect(row!.joinedAt).not.toBeNull();
    const actions = (await getDb().select().from(auditLog)).map((entry) => entry.action);
    expect(actions).toEqual(["member.joined", "sign_in.email"]);
  });

  it("answers the same for an unknown address and creates no account", async () => {
    expect(await codeFor("nobody@example.org")).toBeUndefined();
    const signedIn = await member("POST", "/api/auth/sign-in/email-otp", {
      body: { email: "nobody@example.org", otp: "123456" },
    });
    expect(signedIn.status).toBe(400);
    expect(await getDb().$count(users)).toBe(0);
  });

  it("refuses a wrong code and one used before", async () => {
    const organization = await createOrganization();
    const user = await createUser({ organizationId: organization.id });
    const otp = await codeFor(user.email);
    const signIn = (code: string) =>
      member("POST", "/api/auth/sign-in/email-otp", { body: { email: user.email, otp: code } });
    expect((await signIn(otp === "000000" ? "111111" : "000000")).status).toBe(400);
    expect((await signIn(otp!)).status).toBe(200);
    expect((await signIn(otp!)).status).toBe(400);
  });

  it("does not tell by its errors whether there is an account", async () => {
    const organization = await createOrganization();
    const user = await createUser({ organizationId: organization.id });
    const otp = await codeFor(user.email);
    const wrong = otp === "000000" ? "111111" : "000000";
    const attempts = async (email: string) => {
      const seen = [];
      for (let count = 0; count < 5; count += 1) {
        const { status, body } = await member("POST", "/api/auth/sign-in/email-otp", {
          body: { email, otp: wrong },
        });
        seen.push({ status, body });
      }
      return seen;
    };
    const known = await attempts(user.email);
    expect(known[4]).toMatchObject({ status: 400, body: { code: "INVALID_OTP" } });
    expect(known).toEqual(await attempts("nobody@example.org"));
  });

  it("serves no other endpoint of the authentication library", async () => {
    for (const path of ["/update-user", "/email-otp/reset-password", "/sign-up/email", "/change-email"])
      expect((await member("POST", `/api/auth${path}`, { body: {} })).status).toBe(404);
  });
});

describe("the way into the admin app", () => {
  const start = async (redirect = "/inbox?type=message") => {
    const response = await admin("GET", `/api/auth/start?redirect=${encodeURIComponent(redirect)}`);
    const state = new URL(response.headers.get("location")!).searchParams.get("state")!;
    return { state, cookie: cookieOf(response.headers) };
  };
  const handoff = (cookie: string, state: string) =>
    member("POST", "/api/v1/admin-handoff", { cookie, body: { state } });
  const callback = (url: string, cookie: string) => {
    const { pathname, search } = new URL(url);
    return admin("GET", pathname + search, { cookie });
  };

  it("carries a fresh passkey sign-in over, once", async () => {
    const user = await createUser({ adminRole: "admin" });
    const { state, cookie } = await start();
    const { body } = await handoff(await memberCookie(user.id, { method: "passkey" }), state);
    const done = await callback(body.url, cookie);
    expect(done.headers.get("location")).toBe("/inbox?type=message");
    const me = await admin("GET", "/api/v1/me", { cookie: cookieOf(done.headers) });
    expect(me.body).toMatchObject({ id: user.id, role: "admin" });
    expect((await callback(body.url, cookie)).headers.get("location")).toBe("/sign-in-failed");
    expect(await getDb().$count(adminSessions)).toBe(1);
  });

  it("falls back to the admin home when a normalized return path is ambiguous", async () => {
    const user = await createUser({ adminRole: "admin" });
    const { state, cookie } = await start("/inbox/..//other.example.org");
    const { body } = await handoff(await memberCookie(user.id, { method: "passkey" }), state);
    expect((await callback(body.url, cookie)).headers.get("location")).toBe("/");
  });

  it("creates just one session when two callbacks arrive together", async () => {
    const user = await createUser({ adminRole: "admin" });
    const { state, cookie } = await start();
    const { body } = await handoff(await memberCookie(user.id, { method: "passkey" }), state);
    const results = await Promise.all([callback(body.url, cookie), callback(body.url, cookie)]);
    expect(results.map((result) => result.headers.get("location")).sort()).toEqual([
      "/inbox?type=message",
      "/sign-in-failed",
    ]);
    expect(await getDb().$count(adminSessions)).toBe(1);
  });

  it("revokes pending codes as well as sessions when an admin loses access", async () => {
    const organization = await createOrganization();
    const user = await createUser({ organizationId: organization.id, adminRole: "admin" });
    const owner = await adminCookie((await createUser({ adminRole: "superadmin" })).id);
    const { state, cookie } = await start();
    const { body } = await handoff(await memberCookie(user.id, { method: "passkey" }), state);
    expect((await admin("DELETE", `/api/v1/admins/${user.id}`, { cookie: owner })).status).toBe(200);
    const restored = await admin("POST", "/api/v1/admins", {
      cookie: owner,
      body: { email: user.email, name: user.name, role: "admin", locale: user.locale },
    });
    expect(restored.status).toBe(201);
    expect((await callback(body.url, cookie)).headers.get("location")).toBe("/sign-in-failed");
    expect(await getDb().$count(adminSessions, eq(adminSessions.userId, user.id))).toBe(0);
  });

  it("needs a passkey sign-in of the last ten minutes", async () => {
    const user = await createUser({ adminRole: "superadmin" });
    const { state } = await start();
    const old = new Date(Date.now() - 11 * 60_000);
    for (const session of [{ method: "email" }, { method: "passkey", createdAt: old }] as const) {
      const response = await handoff(await memberCookie(user.id, session), state);
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("passkey_required");
    }
  });

  it("refuses members, another browser's state and foreign redirects", async () => {
    const organization = await createOrganization();
    const person = await createUser({ organizationId: organization.id });
    const { state } = await start();
    expect((await handoff(await memberCookie(person.id, { method: "passkey" }), state)).status).toBe(403);

    const user = await createUser({ adminRole: "admin" });
    const { body } = await handoff(await memberCookie(user.id, { method: "passkey" }), state);
    const other = await start("//evil.example");
    expect((await callback(body.url, other.cookie)).headers.get("location")).toBe("/sign-in-failed");
    expect(other.cookie).not.toContain("evil");
  });

  it("ends when the role is taken away", async () => {
    const user = await createUser({ adminRole: "admin" });
    const { state, cookie } = await start();
    const { body } = await handoff(await memberCookie(user.id, { method: "passkey" }), state);
    const session = cookieOf((await callback(body.url, cookie)).headers);
    await getDb().update(users).set({ adminRole: null }).where(eq(users.id, user.id));
    expect((await admin("GET", "/api/v1/me", { cookie: session })).status).toBe(401);
  });
});

it("does not let an email sign-in change an admin's passkeys", async () => {
  const user = await createUser({ adminRole: "admin" });
  const register = async (method: "email" | "passkey") =>
    member("GET", "/api/auth/passkey/generate-register-options", {
      cookie: await memberCookie(user.id, { method }),
    });
  expect((await register("email")).status).toBe(200);
  const [key] = await getDb()
    .insert(passkeys)
    .values({
      userId: user.id,
      credentialID: "one",
      publicKey: "key",
      counter: 0,
      deviceType: "singleDevice",
      backedUp: false,
    })
    .returning();
  expect((await register("email")).status).toBe(403);
  expect((await register("passkey")).status).toBe(200);
  const rename = async (method: "email" | "passkey") =>
    member("POST", "/api/auth/passkey/update-passkey", {
      cookie: await memberCookie(user.id, { method }),
      body: { id: key!.id, name: "Laptop" },
    });
  expect((await rename("email")).status).toBe(403);
  expect((await rename("passkey")).status).toBe(200);
});

describe("two apps in one server", () => {
  it("requires the member origin on every authentication write, even before sign-in", async () => {
    for (const [method, route] of AUTH_ROUTES) {
      if (method !== "POST") continue;
      for (const origin of ["", "null", "http://admin.localhost:5181"]) {
        const response = await member(method, `/api/auth${route}`, { headers: { origin }, body: {} });
        expect(response.status, route).toBe(403);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
      }
    }
  });

  it("keeps each API and session on its own host", async () => {
    const organization = await createOrganization();
    const user = await createUser({ organizationId: organization.id, adminRole: "superadmin" });
    const cookie = await memberCookie(user.id, { method: "passkey" });
    expect((await member("GET", "/api/v1/me", { cookie })).status).toBe(200);
    expect((await admin("GET", "/api/v1/me", { cookie })).status).toBe(401);
    expect((await admin("GET", "/api/v1/config")).status).toBe(401);
    expect((await member("GET", "/api/auth/start")).status).toBe(404);
    expect((await member("GET", "/api/v1/me", { cookie, headers: { host: "other.example" } })).status).toBe(
      421,
    );
  });

  it("refuses changes from another origin, including the other app", async () => {
    const organization = await createOrganization();
    const user = await createUser({ organizationId: organization.id });
    const cookie = await memberCookie(user.id);
    const change = (origin: string) =>
      member("PATCH", "/api/v1/me", { cookie, body: { name: "New" }, headers: { origin } });
    expect((await change("http://admin.localhost:5181")).status).toBe(403);
    expect((await change("http://localhost:5180")).status).toBe(200);
  });
});
