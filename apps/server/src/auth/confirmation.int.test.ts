import { desc, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_PASSKEYS } from "@membership/shared/api/member";
import type { AdminRole } from "@membership/shared/roles";
import { getDb } from "../db/client";
import { auditLog, backupCodes, emails, passkeys, sessionChecks } from "../db/schema";
import { createOrganization, createUser, member, memberCookie, resetDatabase } from "../test/helpers";
import { createDevice } from "../test/passkey";

beforeEach(resetDatabase);

/** A session from yesterday: signing in just now would count as the first proof. */
async function signedIn(adminRole: AdminRole | null = null) {
  const organization = await createOrganization();
  const user = await createUser({ organizationId: organization.id, adminRole });
  return { user, cookie: await memberCookie(user.id, { createdAt: new Date(Date.now() - 2 * 86_400_000) }) };
}

const post = (cookie: string, path: string, body: unknown = {}) =>
  member("POST", `/api/v1${path}`, { cookie, body });
const cookiesOf = (headers: Headers) =>
  headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
type Device = ReturnType<typeof createDevice>;

async function challenge(cookie: string, passkeyId?: string): Promise<string> {
  const response = await post(cookie, "/passkeys/challenge", { passkeyId });
  expect(response.status).toBe(200);
  return response.body.challenge;
}
const confirmWith = async (cookie: string, device: Device) =>
  post(cookie, "/confirmation", { answer: device.get(await challenge(cookie)) });

async function emailedCode(cookie: string): Promise<string> {
  expect((await post(cookie, "/confirmation/code")).status).toBe(200);
  const [mail] = await getDb().select().from(emails).orderBy(desc(emails.createdAt)).limit(1);
  return /^\d{6}$/m.exec(mail!.text)![0];
}
const wrong = (code: string) => (code === "000000" ? "111111" : "000000");

const askToAdd = (cookie: string) => member("GET", "/api/auth/passkey/generate-register-options", { cookie });
async function add(cookie: string, device = createDevice()) {
  const options = await askToAdd(cookie);
  if (options.status !== 200) return options;
  return member("POST", "/api/auth/passkey/verify-registration", {
    cookie: `${cookie}; ${cookiesOf(options.headers)}`,
    body: { response: device.create(options.body.challenge), name: "New" },
  });
}
const rename = (cookie: string, id: string) =>
  member("POST", "/api/auth/passkey/update-passkey", { cookie, body: { id, name: "Renamed" } });
const remove = (cookie: string, id: string) =>
  member("POST", "/api/auth/passkey/delete-passkey", { cookie, body: { id } });

const needsConfirmation = { status: 403, body: { code: "CONFIRMATION_REQUIRED" } };

describe("changing passkeys", () => {
  it("needs a confirmation for each change", async () => {
    const { user, cookie } = await signedIn();
    const device = createDevice();
    const key = await device.save(user.id);
    for (const change of [() => add(cookie), () => rename(cookie, key.id), () => remove(cookie, key.id)]) {
      expect(await change()).toMatchObject(needsConfirmation);
      expect((await confirmWith(cookie, device)).status).toBe(200);
      expect((await change()).status).toBe(200);
      expect(await askToAdd(cookie)).toMatchObject(needsConfirmation);
    }
    const names = (await getDb().select().from(passkeys)).map((row) => row.name);
    expect(names).toEqual(["New"]);
    const actions = (await getDb().select().from(auditLog)).map((entry) => entry.action);
    expect(actions).toEqual(["passkey.added", "passkey.removed"]);
  });

  it("takes a confirmation with a passkey that was added here", async () => {
    const { cookie } = await signedIn();
    const device = createDevice();
    await post(cookie, "/confirmation", { code: await emailedCode(cookie) });
    expect((await add(cookie, device)).status).toBe(200);
    expect((await confirmWith(cookie, device)).status).toBe(200);
  });

  it("keeps a confirmation to its session and to five minutes", async () => {
    const { user, cookie } = await signedIn();
    const device = createDevice();
    await device.save(user.id);
    await confirmWith(cookie, device);
    expect(await askToAdd(await memberCookie(user.id))).toMatchObject(needsConfirmation);
    await getDb()
      .update(sessionChecks)
      .set({ confirmedUntil: sql`now() - interval '1 second'` });
    expect(await askToAdd(cookie)).toMatchObject(needsConfirmation);
  });

  it("lets a person without a passkey create the first one right after signing in", async () => {
    const user = await createUser({ adminRole: "admin" });
    const cookie = await memberCookie(user.id);
    expect((await add(cookie)).status).toBe(200);
    expect(await add(cookie)).toMatchObject(needsConfirmation);
    const { cookie: old } = await signedIn("admin");
    expect(await askToAdd(old)).toMatchObject(needsConfirmation);
  });

  it(`allows ${MAX_PASSKEYS} passkeys`, async () => {
    const { user, cookie } = await signedIn();
    const device = createDevice();
    await device.save(user.id);
    for (let count = 1; count < MAX_PASSKEYS - 1; count += 1) await createDevice().save(user.id);
    await confirmWith(cookie, device);
    expect((await add(cookie)).status).toBe(200);
    await confirmWith(cookie, device);
    expect(await add(cookie)).toMatchObject({ status: 409, body: { code: "TOO_MANY_PASSKEYS" } });
  });
});

describe("a passkey as proof", () => {
  it("refuses another person's passkey, another origin and an answer used before", async () => {
    const { user, cookie } = await signedIn();
    const device = createDevice();
    await device.save(user.id);
    const stranger = createDevice();
    await stranger.save((await signedIn()).user.id);
    const failed = { status: 403, body: { error: { code: "passkey_failed" } } };
    expect(await confirmWith(cookie, stranger)).toMatchObject(failed);
    const elsewhere = device.get(await challenge(cookie), "https://evil.example");
    expect(await post(cookie, "/confirmation", { answer: elsewhere })).toMatchObject(failed);
    expect(await post(cookie, "/confirmation", { answer: { id: device.credentialID } })).toMatchObject(
      failed,
    );
    const answer = device.get(await challenge(cookie));
    expect((await post(cookie, "/confirmation", { answer })).status).toBe(200);
    expect(await post(cookie, "/confirmation", { answer })).toMatchObject(failed);
  });

  it("can be tested, which confirms nothing", async () => {
    const { user, cookie } = await signedIn();
    const [first, second] = [createDevice(), createDevice()];
    const key = await first.save(user.id);
    await second.save(user.id);
    const test = async (device: Device) =>
      post(cookie, `/passkeys/${key.id}/test`, { answer: device.get(await challenge(cookie, key.id)) });
    expect((await test(first)).status).toBe(200);
    expect((await test(second)).status).toBe(403);
    expect(await askToAdd(cookie)).toMatchObject(needsConfirmation);
    const { cookie: other } = await signedIn();
    expect((await post(other, "/passkeys/challenge", { passkeyId: key.id })).status).toBe(404);
  });
});

describe("a code by email as proof", () => {
  it("is enough for members, also with a passkey", async () => {
    const { user, cookie } = await signedIn();
    const key = await createDevice().save(user.id);
    const code = await emailedCode(cookie);
    expect((await post(cookie, "/confirmation", { code })).status).toBe(200);
    expect((await rename(cookie, key.id)).status).toBe(200);
    // Used once.
    expect((await post(cookie, "/confirmation", { code })).body.error.code).toBe("code_used_up");
  });

  it("allows three tries, and ten codes per hour", async () => {
    const { cookie } = await signedIn();
    const code = await emailedCode(cookie);
    const codes = [];
    for (const attempt of [wrong(code), wrong(code), wrong(code), code])
      codes.push((await post(cookie, "/confirmation", { code: attempt })).body.error.code);
    expect(codes).toEqual(["code_wrong", "code_wrong", "code_used_up", "code_used_up"]);
    for (let count = 1; count < 10; count += 1) await emailedCode(cookie);
    expect((await post(cookie, "/confirmation/code")).status).toBe(429);
  });
});

describe("backup codes", () => {
  async function adminWithCodes() {
    const { user, cookie } = await signedIn("admin");
    const device = createDevice();
    const key = await device.save(user.id);
    expect((await post(cookie, "/backup-codes")).body.error.code).toBe("confirmation_required");
    await confirmWith(cookie, device);
    const { status, body } = await post(cookie, "/backup-codes");
    expect(status).toBe(201);
    return { user, cookie, device, key, codes: body.codes as string[] };
  }

  it("bring an admin back who has lost the passkey, together with a code by email", async () => {
    const { user, cookie, key, codes } = await adminWithCodes();
    expect(new Set(codes).size).toBe(10);
    const code = await emailedCode(cookie);
    // Access to the mailbox alone is not enough.
    expect((await post(cookie, "/confirmation", { code })).body.error.code).toBe("backup_code_wrong");
    expect(await askToAdd(cookie)).toMatchObject(needsConfirmation);
    const typed = codes[0]!.toUpperCase().replaceAll("-", " ");
    expect((await post(cookie, "/confirmation", { code, backupCode: typed })).status).toBe(200);
    expect((await remove(cookie, key.id)).status).toBe(200);
    const me = await member("GET", "/api/v1/me", { cookie });
    expect(me.body).toMatchObject({ passkeys: 0, backupCodes: 9 });

    await createDevice().save(user.id);
    const again = { code: await emailedCode(cookie), backupCode: codes[0] };
    expect((await post(cookie, "/confirmation", again)).body.error.code).toBe("backup_code_wrong");
  });

  it("do not work without the code by email, and stay unused", async () => {
    const { user, cookie, codes } = await adminWithCodes();
    const code = await emailedCode(cookie);
    const response = await post(cookie, "/confirmation", { code: wrong(code), backupCode: codes[0] });
    expect(response.body.error.code).toBe("code_wrong");
    expect(await getDb().$count(backupCodes, eq(backupCodes.userId, user.id))).toBe(10);
  });

  it("stop working when a new set is created", async () => {
    const { user, cookie, device, codes } = await adminWithCodes();
    await confirmWith(cookie, device);
    const { body } = await post(cookie, "/backup-codes");
    expect(await getDb().$count(backupCodes, eq(backupCodes.userId, user.id))).toBe(10);
    const code = await emailedCode(cookie);
    expect((await post(cookie, "/confirmation", { code, backupCode: codes[1] })).status).toBe(403);
    expect((await post(cookie, "/confirmation", { code, backupCode: body.codes[1] })).status).toBe(200);
  });

  it("do not work for another person, and are only for admins with a passkey", async () => {
    const { codes } = await adminWithCodes();
    const { user, cookie } = await signedIn("admin");
    expect((await post(cookie, "/backup-codes")).status).toBe(403);
    await createDevice().save(user.id);
    const response = await post(cookie, "/confirmation", {
      code: await emailedCode(cookie),
      backupCode: codes[0],
    });
    expect(response.body.error.code).toBe("backup_code_wrong");
  });

  it("do not count a confirmation by email that is older than the admin's first passkey", async () => {
    const { user, cookie } = await signedIn("admin");
    await post(cookie, "/confirmation", { code: await emailedCode(cookie) });
    expect((await askToAdd(cookie)).status).toBe(200);
    await createDevice().save(user.id);
    expect(await askToAdd(cookie)).toMatchObject(needsConfirmation);
  });
});
