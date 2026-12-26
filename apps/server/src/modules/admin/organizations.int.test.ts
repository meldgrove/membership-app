import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, today } from "../../core/dates";
import { getDb } from "../../db/client";
import {
  activityDays,
  answers,
  auditLog,
  emails,
  organizations,
  rounds,
  sessions,
  users,
} from "../../db/schema";
import {
  admin,
  createOrganization,
  createUser,
  member,
  memberCookie,
  resetDatabase,
} from "../../test/helpers";
import { closedRound, createRun, openRound, signIn } from "./test-data";

let cookie: string;
beforeEach(async () => {
  await resetDatabase();
  ({ cookie } = await signIn());
});

const api = (method: string, path: string, body?: unknown) =>
  admin(method, `/api/v1${path}`, { cookie, body });
const actions = async () =>
  (await getDb().select().from(auditLog).orderBy(auditLog.id)).map((row) => row.action);
const NEW = {
  name: "New Example",
  seats: 3,
  membershipStart: "2026-01-01",
  membershipEnd: null,
  notes: " ",
  lead: { name: "Lea", email: "Lea@Example.org", locale: "en" },
};

describe("creating an organization", () => {
  it("invites its lead", async () => {
    const { status, body } = await api("POST", "/organizations", NEW);
    expect(status).toBe(201);
    expect(body).toMatchObject({
      name: "New Example",
      state: "active",
      members: 1,
      invited: 1,
      notes: null,
      round: null,
      rounds: [],
      runs: [],
      people: [{ email: "lea@example.org", role: "lead", status: "invited" }],
    });
    const [email] = await getDb().select().from(emails);
    expect(email).toMatchObject({ kind: "invitation", recipient: "lea@example.org" });
    expect(await actions()).toEqual(["organization.created", "member.invited"]);
  });

  it("creates nothing when the lead's address is taken or the period is wrong", async () => {
    const other = await createOrganization();
    await createUser({ email: "lea@example.org", organizationId: other.id });
    expect((await api("POST", "/organizations", NEW)).body.error.code).toBe("email_taken");
    const wrong = await api("POST", "/organizations", { ...NEW, membershipEnd: "2025-12-31" });
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.fields).toHaveProperty("membershipEnd");
    expect(await getDb().$count(organizations)).toBe(1);
  });
});

describe("changing an organization", () => {
  it("keeps enough seats for its people and a sensible period", async () => {
    const organization = await createOrganization({ seats: 5, membershipStart: "2026-01-01" });
    for (let count = 0; count < 3; count++) await createUser({ organizationId: organization.id });
    const path = `/organizations/${organization.id}`;
    const refused = await api("PATCH", path, { seats: 2 });
    expect(refused.status).toBe(422);
    expect(refused.body.error.fields).toHaveProperty("seats");
    expect((await api("PATCH", path, { seats: 3 })).body.seats).toBe(3);
    expect((await api("PATCH", path, { membershipEnd: "2025-06-01" })).status).toBe(422);
    expect(
      (
        await api("POST", `${path}/members`, {
          email: "more@example.org",
          role: "member",
          locale: "de",
        })
      ).body.error.code,
    ).toBe("no_seats");
  });

  it("logs what changed", async () => {
    const organization = await createOrganization();
    const path = `/organizations/${organization.id}`;
    expect((await api("PATCH", path, { paused: true })).body.state).toBe("paused");
    await api("PATCH", path, { paused: true, name: organization.name });
    await api("PATCH", path, { paused: false, notes: "Call them" });
    expect(await actions()).toEqual(["organization.paused", "organization.updated", "organization.resumed"]);
  });
});

describe("deleting an organization", () => {
  it("needs the exact name", async () => {
    const organization = await createOrganization({ name: "Example" });
    for (const confirmName of ["example", "Example ", ""])
      expect((await api("DELETE", `/organizations/${organization.id}`, { confirmName })).status).toBe(422);
    expect(await getDb().$count(organizations)).toBe(1);
  });

  it("deletes its people and rounds, but keeps admins' accounts", async () => {
    const organization = await createOrganization({ name: "Example" });
    const person = await createUser({ organizationId: organization.id });
    const both = await createUser({ organizationId: organization.id, role: "lead", adminRole: "admin" });
    await memberCookie(both.id);
    await getDb().insert(activityDays).values({ userId: both.id, day: today() });
    await openRound(organization.id, 2);
    const deleted = await api("DELETE", `/organizations/${organization.id}`, { confirmName: "Example" });
    expect(deleted.status).toBe(200);
    expect(await getDb().select().from(users).where(eq(users.id, person.id))).toEqual([]);
    const [kept] = await getDb().select().from(users).where(eq(users.id, both.id));
    expect(kept).toMatchObject({ organizationId: null, role: "member", adminRole: "admin" });
    for (const table of [rounds, answers, sessions, activityDays])
      expect(await getDb().$count(table)).toBe(0);
    const { body } = await api("GET", "/log");
    expect(body.items[0]).toMatchObject({
      action: "organization.deleted",
      actor: "Ada Admin",
      organization: { id: organization.id, name: "Example" },
    });
  });
});

it("lists organizations by state and text", async () => {
  const yesterday = addDays(today(), -1);
  await createOrganization({ name: "b 100% active", membershipEnd: today() });
  const paused = await createOrganization({ name: "A paused", paused: true });
  await createOrganization({ name: "c ended", membershipEnd: yesterday });
  await createOrganization({ name: "d ended and paused", membershipEnd: yesterday, paused: true });
  const person = await createUser({ organizationId: paused.id });
  await createUser({ organizationId: paused.id, joinedAt: null });
  await getDb()
    .insert(activityDays)
    .values([
      { userId: person.id, day: "2026-01-01" },
      { userId: person.id, day: "2026-02-01" },
    ]);
  await closedRound(paused.id);
  await openRound(paused.id, 1, 3, 2);
  const names = async (query: string) => {
    const { body } = await api("GET", `/organizations?${query}`);
    return { total: body.total, names: body.items.map((row: { name: string }) => row.name) };
  };
  const all = await api("GET", "/organizations");
  expect(all.body.items.map((row: { state: string }) => row.state)).toEqual([
    "paused",
    "active",
    "ended",
    "ended",
  ]);
  expect(all.body.items[0]).toMatchObject({
    members: 2,
    invited: 1,
    lastActiveOn: "2026-02-01",
    round: { number: 2, status: "open", answered: 1, total: 14 },
  });
  expect(await names("state=active")).toEqual({ total: 1, names: ["b 100% active"] });
  expect(await names("state=paused")).toEqual({ total: 1, names: ["A paused"] });
  expect((await names("state=ended")).total).toBe(2);
  expect(await names("limit=1&offset=1")).toEqual({ total: 4, names: ["b 100% active"] });
  expect((await names(`q=${encodeURIComponent("%")}`)).names).toEqual(["b 100% active"]);
  expect((await names("q=_")).total).toBe(0);
});

it("shows runs with the last note and the learning", async () => {
  const organization = await createOrganization();
  await createRun(organization.id, { state: "stuck", note: "We need help" });
  const { body } = await api("GET", `/organizations/${organization.id}`);
  expect(body.runs).toMatchObject([
    { status: "running", lastNote: "We need help", learning: null, lastCheckIn: { state: "stuck" } },
  ]);
});

describe("members", () => {
  it("lists members of every organization", async () => {
    const organization = await createOrganization();
    const ada = await createUser({ organizationId: organization.id, name: "Ada", role: "lead" });
    await createUser({ organizationId: organization.id, name: "ben" });
    await createUser({ organizationId: organization.id, name: "", email: "c@example.org", joinedAt: null });
    await getDb().insert(activityDays).values({ userId: ada.id, day: "2026-03-01" });
    const { body } = await api("GET", "/members");
    expect(body.total).toBe(3);
    expect(body.items).toMatchObject([
      { name: "Ada", status: "active", lastActiveOn: "2026-03-01" },
      { name: "ben", lastActiveOn: null },
      { name: "", status: "invited" },
    ]);
    expect((await api("GET", "/members?status=invited&role=member")).body.total).toBe(1);
    expect((await api("GET", "/members?q=BEN")).body.items).toHaveLength(1);
  });

  it("uses the current role after waiting for a membership change", async () => {
    const organization = await createOrganization();
    const person = await createUser({ organizationId: organization.id });
    const previous = await createUser({ organizationId: organization.id, role: "lead" });
    let demote!: ReturnType<typeof api>;
    await getDb().transaction(async (tx) => {
      await tx.select().from(organizations).where(eq(organizations.id, organization.id)).for("update");
      demote = api("PATCH", `/members/${person.id}`, { role: "member" });
      // Hold the first change open until the second one is waiting for it.
      await vi.waitFor(async () => {
        const { rows } = await tx.execute(sql`
          select 1 from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`);
        expect(rows).toHaveLength(1);
      });
      await tx.update(users).set({ role: "lead" }).where(eq(users.id, person.id));
      await tx.update(users).set({ role: "member" }).where(eq(users.id, previous.id));
    });
    expect((await demote).body).toMatchObject({ error: { code: "last_lead" } });
  });

  it("fills the last seat once when a lead and an admin invite at the same time", async () => {
    const organization = await createOrganization({ seats: 2 });
    const lead = await createUser({ organizationId: organization.id, role: "lead" });
    const leadCookie = await memberCookie(lead.id);
    const results = await Promise.all([
      member("POST", "/api/v1/team", { cookie: leadCookie, body: { emails: ["one@example.org"] } }),
      api("POST", `/organizations/${organization.id}/members`, {
        email: "two@example.org",
        role: "member",
        locale: "en",
      }),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(results.find(({ status }) => status === 409)!.body.error.code).toBe("no_seats");
    expect(await getDb().$count(users, eq(users.organizationId, organization.id))).toBe(2);
    expect(await getDb().$count(emails, eq(emails.kind, "invitation"))).toBe(1);
    expect(await actions()).toEqual(["member.invited"]);
  });

  it("keeps a lead, the answers of an open round, and admins", async () => {
    const organization = await createOrganization();
    const lead = await createUser({ organizationId: organization.id, role: "lead" });
    const both = await createUser({ organizationId: organization.id, adminRole: "admin" });
    await openRound(organization.id, 3);
    expect((await api("DELETE", `/members/${lead.id}`)).body.error.code).toBe("last_lead");
    expect((await api("PATCH", `/members/${lead.id}`, { role: "member" })).body.error.code).toBe("last_lead");
    expect((await api("PATCH", `/members/${both.id}`, { name: "Kim" })).body.name).toBe("Kim");

    const run = await createRun(organization.id, { ownerId: both.id });
    expect((await api("DELETE", `/members/${both.id}`)).status).toBe(200);
    const { body } = await api("GET", `/organizations/${organization.id}`);
    expect(body.rounds[0]).toMatchObject({ status: "open", answered: 3 });
    expect(body.runs).toMatchObject([{ id: run.id, owner: null }]);
    const [kept] = await getDb().select().from(users).where(eq(users.id, both.id));
    expect(kept).toMatchObject({ organizationId: null, adminRole: "admin" });
    expect((await api("DELETE", `/members/${both.id}`)).status).toBe(404);
  });
});
