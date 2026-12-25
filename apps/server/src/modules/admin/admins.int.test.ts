import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { LOG_ACTIONS } from "@membership/shared/log-actions";
import { getDb } from "../../db/client";
import { adminSessions, auditLog, emails, statements, users } from "../../db/schema";
import {
  admin,
  adminCookie,
  createOrganization,
  createStatements,
  createUser,
  resetDatabase,
} from "../../test/helpers";
import { closedRound, createRun, EXPERIMENT, signIn } from "./test-data";

let cookie: string;
let me: { id: string };
beforeEach(async () => {
  await resetDatabase();
  ({ cookie, user: me } = await signIn());
});

const api = (method: string, path: string, body?: unknown, as = cookie) =>
  admin(method, `/api/v1${path}`, { cookie: as, body });
const log = () => getDb().select().from(auditLog).orderBy(auditLog.id);

describe("admins", () => {
  it("adds a new person and gives an existing member the role", async () => {
    const organization = await createOrganization();
    const member = await createUser({ organizationId: organization.id, name: "Kim" });
    const input = { name: "New", role: "admin", locale: "en" };
    const added = await api("POST", "/admins", { ...input, email: "new@example.org" });
    expect(added.status).toBe(201);
    expect(added.body.admins).toMatchObject([
      { name: "Ada Admin", role: "superadmin", passkeys: 0 },
      { name: "New", role: "admin", lastSignInAt: null },
    ]);
    await api("POST", "/admins", { ...input, email: member.email });
    const [row] = await getDb().select().from(users).where(eq(users.id, member.id));
    expect(row).toMatchObject({ adminRole: "admin", organizationId: organization.id, name: "Kim" });
    expect((await api("POST", "/admins", { ...input, email: member.email })).status).toBe(409);
    expect((await getDb().select().from(emails)).map((email) => email.kind)).toEqual([
      "admin_invitation",
      "admin_invitation",
    ]);
    expect(await log()).toMatchObject([
      { category: "security", action: "admin.added", subject: "New" },
      { category: "security", action: "admin.added", subject: "Kim" },
    ]);
  });

  it("ends access at once and deletes an account without an organization", async () => {
    const organization = await createOrganization();
    const member = await createUser({ organizationId: organization.id, adminRole: "admin" });
    const other = await createUser({ adminRole: "admin" });
    const session = await adminCookie(member.id);
    expect((await api("GET", "/admins/names", undefined, session)).body.admins).toHaveLength(3);
    for (const { id } of [member, other]) expect((await api("DELETE", `/admins/${id}`)).status).toBe(200);
    expect((await api("GET", "/me", undefined, session)).status).toBe(401);
    expect(await getDb().$count(adminSessions, eq(adminSessions.userId, member.id))).toBe(0);
    const left = (await getDb().select().from(users)).map((user) => user.id);
    expect(left.sort()).toEqual([me.id, member.id].sort());
    expect((await api("DELETE", `/admins/${member.id}`)).status).toBe(404);
  });

  it("keeps the last superadmin", async () => {
    expect((await api("PATCH", `/admins/${me.id}`, { role: "admin" })).body.error.code).toBe(
      "last_superadmin",
    );
    expect((await api("DELETE", `/admins/${me.id}`)).body.error.code).toBe("last_superadmin");
    expect((await api("PATCH", `/admins/${me.id}`, { role: "superadmin" })).status).toBe(200);
  });

  it("keeps one of two superadmins who step down at the same time", async () => {
    const other = await createUser({ adminRole: "superadmin" });
    const session = await adminCookie(other.id);
    const results = await Promise.all([
      api("PATCH", `/admins/${me.id}`, { role: "admin" }),
      api("DELETE", `/admins/${other.id}`, undefined, session),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(await getDb().$count(users, eq(users.adminRole, "superadmin"))).toBe(1);
  });
});

it("reads and changes the settings", async () => {
  expect((await api("GET", "/settings")).body).toEqual({ roundEveryMonths: 3, roundDays: 21 });
  const settings = { roundEveryMonths: 6, roundDays: 14 };
  expect((await api("PUT", "/settings", settings)).body).toEqual(settings);
  expect((await api("GET", "/settings")).body).toEqual(settings);
  expect((await api("PUT", "/settings", { roundEveryMonths: 0, roundDays: 14 })).status).toBe(422);
  expect((await log()).map((row) => row.action)).toEqual(["settings.updated"]);
});

describe("the log", () => {
  it("filters by text, category, organization and whole days in the app's time zone", async () => {
    const organization = await createOrganization();
    const row = { category: "member" as const, action: "member.joined" };
    await getDb()
      .insert(auditLog)
      .values([
        { ...row, at: new Date("2026-03-09T22:59:00Z"), subject: "the day before" },
        { ...row, at: new Date("2026-03-09T23:01:00Z"), subject: "first 100%" },
        { ...row, at: new Date("2026-03-10T22:59:00Z"), subject: "last", organizationId: organization.id },
        { ...row, at: new Date("2026-03-10T23:01:00Z"), subject: "the day after", category: "system" },
      ]);
    const subjects = async (query: string) =>
      (await api("GET", `/log?${query}`)).body.items.map((entry: { subject: string }) => entry.subject);
    expect(await subjects("from=2026-03-10&to=2026-03-10")).toEqual(["last", "first 100%"]);
    expect(await subjects("category=system")).toEqual(["the day after"]);
    expect(await subjects(`organizationId=${organization.id}`)).toEqual(["last"]);
    expect(await subjects("q=0%25")).toEqual(["first 100%"]);
    const { body } = await api("GET", "/log?limit=1&offset=1");
    expect(body).toMatchObject({ total: 4, items: [{ subject: "last", actor: null }] });
    expect((await api("GET", "/log?category=system")).body.items[0].organization).toBeNull();
  });

  it("shows on the dashboard to superadmins only", async () => {
    await api("PUT", "/settings", { roundEveryMonths: 6, roundDays: 14 });
    expect((await api("GET", "/dashboard")).body.recent).toHaveLength(1);
    const { cookie: plain } = await signIn("admin");
    expect((await api("GET", "/dashboard", undefined, plain)).body.recent).toEqual([]);
  });
});

describe("statements", () => {
  type Statement = { id: string; dimension: string; position: number; uses: number };
  const people = (body: { statements: Statement[] }) =>
    body.statements.filter((statement) => statement.dimension === "people");
  const input = { dimension: "people", text: { de: "Neu", en: "New" }, active: true };

  it("adds at the end, reorders and moves between dimensions", async () => {
    await createStatements();
    const created = people((await api("POST", "/content/statements", input)).body);
    expect(created.map((statement) => statement.position)).toEqual([1, 2, 3]);
    const ids = created.map((statement) => statement.id).reverse();
    const ordered = await api("PUT", "/content/statements/order", { dimension: "people", ids });
    expect(people(ordered.body).map((statement) => statement.id)).toEqual(ids);
    for (const wrong of [ids.slice(1), [ids[0], ids[0], ids[1]]])
      expect(
        (await api("PUT", "/content/statements/order", { dimension: "people", ids: wrong })).status,
      ).toBe(422);
    const moved = await api("PUT", `/content/statements/${ids[0]}`, { ...input, dimension: "assets" });
    expect(moved.body.statements.find((row: Statement) => row.id === ids[0])).toMatchObject({
      dimension: "assets",
      position: 3,
    });
  });

  it("never changes rounds, and keeps statements that a round asked", async () => {
    const organization = await createOrganization();
    const round = await closedRound(organization.id, 3);
    const { id, dimension } = round.statements[0]!;
    const { body } = await api("PUT", `/content/statements/${id}`, { ...input, dimension, active: false });
    expect(body.statements.find((row: Statement) => row.id === id)).toMatchObject({
      text: input.text,
      active: false,
      uses: 1,
    });
    const [kept] = await getDb().query.rounds.findMany();
    expect(kept!.statements).toEqual(round.statements);
    expect((await api("DELETE", `/content/statements/${id}`)).body.error.code).toBe("in_use");
    const [unused] = people((await api("POST", "/content/statements", input)).body).slice(-1);
    expect((await api("DELETE", `/content/statements/${unused!.id}`)).status).toBe(200);
    expect(await getDb().$count(statements, eq(statements.id, unused!.id))).toBe(0);
  });
});

it("manages experiments, and keeps those that someone tried", async () => {
  const organization = await createOrganization();
  const { experimentId } = await createRun(organization.id);
  expect((await api("DELETE", `/content/experiments/${experimentId}`)).body.error.code).toBe("in_use");
  const created = await api("POST", "/content/experiments", EXPERIMENT);
  expect(created.body).toEqual({ ...EXPERIMENT, id: expect.any(String), uses: 0 });
  const path = `/content/experiments/${created.body.id}`;
  expect((await api("PUT", path, { ...EXPERIMENT, weeks: 4, published: false })).body).toMatchObject({
    weeks: 4,
    published: false,
  });
  expect((await api("GET", "/content/experiments")).body.experiments).toHaveLength(2);
  expect((await api("DELETE", path)).status).toBe(200);
  const actions = (await log()).map((row) => row.action);
  expect(actions).toHaveLength(3);
  for (const action of actions) expect(LOG_ACTIONS).toContain(action);
});
