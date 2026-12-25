import { beforeEach, expect, it } from "vitest";
import { ADMIN_MODULES } from "..";
import { getDb } from "../../db/client";
import { submissions, supportMessages, supportThreads } from "../../db/schema";
import { admin, createOrganization, createUser, resetDatabase } from "../../test/helpers";
import { closedRound, createRun, openRound, signIn } from "./test-data";

beforeEach(resetDatabase);

const ID = "00000000-0000-4000-8000-000000000000";
const SUPERADMIN_ONLY = new Set([
  "DELETE /organizations/:id",
  "GET /log",
  "GET /settings",
  "PUT /settings",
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

it("never answers with results per statement, or scores of few people", async () => {
  const { cookie } = await signIn();
  const organization = await createOrganization();
  const people = await Promise.all(
    [1, 2, 3, 4].map(() => createUser({ organizationId: organization.id, role: "lead" })),
  );
  const [small, big] = [
    await closedRound(organization.id, 2, { number: 1 }),
    await closedRound(organization.id, 3, { number: 2, value: 4 }),
  ];
  await getDb()
    .insert(submissions)
    .values({ roundId: big.id, userId: people[0]!.id, submittedAt: new Date() });
  await openRound(organization.id, [people[0]!.id, people[1]!.id, people[2]!.id], 3, 3);
  await createRun(organization.id, { ownerId: people[0]!.id, state: "stuck" });
  const [thread] = await getDb()
    .insert(supportThreads)
    .values({ userId: people[0]!.id, subject: "Question" })
    .returning();
  await getDb()
    .insert(supportMessages)
    .values({ threadId: thread!.id, authorName: "Lead", fromAdmin: false, body: "Hello" });

  const detail = (await admin("GET", `/api/v1/organizations/${organization.id}`, { cookie })).body;
  expect(detail.rounds).toMatchObject([
    { number: 3, status: "open", respondents: 3, invited: 4, scores: null },
    { id: big.id, number: 2, status: "closed", respondents: 3, scores: { people: 4 } },
    { id: small.id, number: 1, status: "closed", respondents: 2, scores: null },
  ]);

  const secret = [
    ...Object.keys(big.results!.statements!),
    ...["distribution", "spread", "unsure", '"answers"', '"results"', '"dimensions"'],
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
