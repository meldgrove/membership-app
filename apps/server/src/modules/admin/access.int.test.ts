import { beforeEach, expect, it } from "vitest";
import { ADMIN_MODULES } from "..";
import { getDb } from "../../db/client";
import { supportMessages, supportThreads } from "../../db/schema";
import {
  admin,
  adminCookie,
  createOrganization,
  createUser,
  member,
  memberCookie,
  resetDatabase,
} from "../../test/helpers";
import { closedRound, createRun, openRound, signIn } from "./test-data";

beforeEach(resetDatabase);

const ID = "00000000-0000-4000-8000-000000000000";
const SUPERADMIN_ONLY = new Set([
  "DELETE /organizations/:id",
  "GET /log",
  "GET /settings",
  "PUT /settings",
  "GET /integrations/email",
  "PUT /integrations/email",
  "DELETE /integrations/email",
  "POST /integrations/email/test",
  "GET /admins",
  "POST /admins",
  "PATCH /admins/:id",
  "DELETE /admins/:id",
]);
/** Every route of the admin API, from the routers themselves, so that a new one cannot be forgotten. */
const ROUTES = ADMIN_MODULES.flatMap((module) => module.routes).map(({ method, path }) => ({
  method,
  path,
  name: `${method} ${path}`,
  url: `/api/v1${path.replace(":id", ID)}`,
}));

it("knows every route of the contract", () => {
  expect(ROUTES.map((route) => route.name).sort()).toEqual(
    [
      ...SUPERADMIN_ONLY,
      "GET /me",
      "PATCH /me",
      "GET /dashboard",
      "GET /inbox",
      "PATCH /inbox/:id",
      "GET /admins/names",
      "GET /support/:id",
      "POST /support/:id/messages",
      "PATCH /support/:id",
      "GET /organizations",
      "POST /organizations",
      "GET /organizations/:id",
      "PATCH /organizations/:id",
      "POST /organizations/:id/members",
      "GET /members",
      "PATCH /members/:id",
      "POST /members/:id/resend",
      "DELETE /members/:id",
      "GET /analytics",
      "GET /content/statements",
      "POST /content/statements",
      "PUT /content/statements/order",
      "PUT /content/statements/:id",
      "DELETE /content/statements/:id",
      "GET /content/experiments",
      "POST /content/experiments",
      "PUT /content/experiments/:id",
      "DELETE /content/experiments/:id",
    ].sort(),
  );
});

it("needs a session everywhere, and a superadmin where it says so", async () => {
  const { cookie } = await signIn("admin");
  for (const { method, url, name } of ROUTES) {
    const options = method === "GET" ? {} : { body: {} };
    expect((await admin(method, url, options)).status, name).toBe(401);
    const { status } = await admin(method, url, { ...options, cookie });
    if (SUPERADMIN_ONLY.has(name)) expect(status, name).toBe(403);
    else expect([200, 404, 422], name).toContain(status);
  }
});

it("never gives an organization's answers away", async () => {
  const { cookie } = await signIn();
  const organization = await createOrganization();
  const lead = await createUser({ organizationId: organization.id, role: "lead" });
  const closed = await closedRound(organization.id, { value: 4 });
  await openRound(organization.id, 3, 3, 2);
  await createRun(organization.id, { ownerId: lead.id, state: "stuck" });
  const [thread] = await getDb()
    .insert(supportThreads)
    .values({ userId: lead.id, subject: "Question" })
    .returning();
  await getDb()
    .insert(supportMessages)
    .values({ threadId: thread!.id, authorName: "Lead", fromAdmin: false, body: "Hello" });

  const detail = (await admin("GET", `/api/v1/organizations/${organization.id}`, { cookie })).body;
  expect(detail.rounds).toMatchObject([
    { number: 2, status: "open", answered: 3, total: 14, scores: null },
    { id: closed.id, number: 1, status: "closed", answered: 14, scores: { people: 4 } },
  ]);

  const secret = [
    ...closed.statements.map((statement) => statement.id),
    ...["unsure", "notApplicable", "not_applicable", '"answers"', '"results"', '"dimensions"'],
  ];
  const ids: Record<string, string> = {
    "/organizations/:id": organization.id,
    "/support/:id": thread!.id,
  };
  for (const { name, path } of ROUTES.filter((route) => route.method === "GET")) {
    const { status, body } = await admin("GET", `/api/v1${path.replace(":id", ids[path] ?? "")}`, { cookie });
    expect(status, name).toBe(200);
    // The questionnaire itself is no secret.
    if (path === "/content/statements") continue;
    const text = JSON.stringify(body);
    for (const word of secret) expect(text, `${name}: ${word}`).not.toContain(word);
  }
});

it("takes away a lead's access to answers even if they stay a superadmin", async () => {
  const { id: organizationId } = await createOrganization();
  const lead = await createUser({ organizationId, role: "lead" });
  const both = await createUser({ organizationId, role: "lead", adminRole: "superadmin" });
  const round = await openRound(organizationId, 1);
  const cookie = await memberCookie(both.id);
  const session = await adminCookie(both.id);
  const change = { cookie: await memberCookie(lead.id) };
  const path = `/api/v1/team/${both.id}`;
  const questionnaire = `/api/v1/rounds/${round.id}/questionnaire`;
  const save = () =>
    member("PUT", `/api/v1/rounds/${round.id}/answers`, {
      cookie,
      body: { statementId: round.statements[0]!.id, value: 5 },
    });

  expect((await save()).status).toBe(200);
  const demoted = await member("PATCH", path, { ...change, body: { role: "member" } });
  expect(demoted.status).toBe(200);
  expect((await save()).status).toBe(403);
  const read = await member("GET", questionnaire, { cookie });
  expect(read.body.answers).toEqual({ [round.statements[0]!.id]: 5 });
  expect(read.headers.get("cache-control")).toBe("private, no-store");

  expect((await member("DELETE", path, change)).status).toBe(200);
  expect((await member("GET", questionnaire, { cookie })).status).toBe(401);
  const signedInAgain = await memberCookie(both.id);
  const denied = await member("GET", questionnaire, { cookie: signedInAgain });
  expect(denied.body.error.code).toBe("no_organization");
  expect(denied.headers.get("cache-control")).toBe("private, no-store");
  const detail = await admin("GET", `/api/v1/organizations/${organizationId}`, { cookie: session });
  expect(detail.body.rounds).toMatchObject([{ id: round.id, answered: 1, scores: null }]);
  expect(detail.headers.get("cache-control")).toBe("private, no-store");
  expect(JSON.stringify(detail.body)).not.toContain(round.statements[0]!.id);
});

it("answers 404 for ids that are not there", async () => {
  const { cookie } = await signIn();
  const body = { body: "Text", status: "open", name: "New", confirmName: "x", role: "admin" };
  for (const [method, path] of [
    ["PATCH", `/inbox/${ID}`],
    ["GET", `/support/${ID}`],
    ["POST", `/support/${ID}/messages`],
    ["PATCH", `/support/${ID}`],
    ["GET", `/organizations/${ID}`],
    ["PATCH", `/organizations/${ID}`],
    ["DELETE", `/organizations/${ID}`],
    ["PATCH", `/members/${ID}`],
    ["POST", `/members/${ID}/resend`],
    ["DELETE", `/members/${ID}`],
    ["DELETE", `/content/statements/${ID}`],
    ["DELETE", `/content/experiments/${ID}`],
    ["PATCH", `/admins/${ID}`],
    ["DELETE", `/admins/${ID}`],
    ["GET", "/organizations/not-an-id"],
  ] as const) {
    const options =
      method === "GET" ? { cookie } : { cookie, body: path.startsWith("/members") ? { name: "New" } : body };
    expect((await admin(method, `/api/v1${path}`, options)).status, `${method} ${path}`).toBe(404);
  }
});
