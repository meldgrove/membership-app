import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { MemberRole } from "@membership/shared/roles";
import { DEFAULT_EXPERIMENTS } from "../../content/experiments";
import { addDays, today } from "../../core/dates";
import { getDb } from "../../db/client";
import {
  auditLog,
  emails,
  experiments,
  organizations,
  rounds,
  runs,
  submissions,
  supportThreads,
  users,
} from "../../db/schema";
import { remindCheckIns } from "../../services/run-jobs";
import { addMessage } from "../../services/support";
import { createOrganization, createUser, member, memberCookie, resetDatabase } from "../../test/helpers";

/* Runs, team and messages: what people in one organization do together. */

beforeEach(resetDatabase);

async function person(organizationId: string, role: MemberRole = "member", values = {}) {
  const user = await createUser({ organizationId, role, ...values });
  return { ...user, cookie: await memberCookie(user.id) };
}
async function team(values: Parameters<typeof createOrganization>[0] = {}) {
  const organization = await createOrganization(values);
  return {
    organization,
    lead: await person(organization.id, "lead", { name: "Lead" }),
    colleague: await person(organization.id, "member", { name: "Colleague" }),
  };
}
const pause = (id: string) =>
  getDb().update(organizations).set({ paused: true }).where(eq(organizations.id, id));
const actions = async () =>
  (await getDb().select().from(auditLog).orderBy(auditLog.id)).map((row) => row.action);

describe("runs", () => {
  const experiment = async (published = true) =>
    (
      await getDb()
        .insert(experiments)
        .values({ ...DEFAULT_EXPERIMENTS[0]!, published })
        .returning()
    )[0]!;
  const start = (cookie: string, experimentId: string, ownerId: string) =>
    member("POST", "/api/v1/runs", {
      cookie,
      body: { experimentId, ownerId, checkInEveryDays: 14, goal: " " },
    });

  it("go from start to finish, by anyone in the organization", async () => {
    const { lead, colleague } = await team();
    const { id: experimentId } = await experiment();
    const started = await start(colleague.cookie, experimentId, lead.id);
    expect(started.body).toMatchObject({
      status: "running",
      owner: { id: lead.id, name: "Lead" },
      startedOn: today(),
      nextCheckInOn: addDays(today(), 14),
      lastCheckIn: null,
    });
    const path = `/api/v1/runs/${started.body.id}`;
    const { cookie } = colleague;
    const patched = await member("PATCH", path, {
      cookie,
      body: { stepsDone: [2, 0, 2], ownerId: colleague.id, goal: "More time" },
    });
    expect(patched.body).toMatchObject({
      stepsDone: [0, 2],
      owner: { name: "Colleague" },
      goal: "More time",
    });
    expect((await member("PATCH", path, { cookie, body: {} })).body.goal).toBe("More time");
    expect((await member("PATCH", path, { cookie, body: { stepsDone: [4] } })).status).toBe(422);
    // An admin rewrites the experiment: the run keeps the steps it started with.
    const { steps } = DEFAULT_EXPERIMENTS[0]!;
    await getDb()
      .update(experiments)
      .set({ steps: [steps[2]!] });
    expect((await member("GET", path, { cookie })).body).toMatchObject({ steps, stepsDone: [0, 2] });
    await getDb().update(runs).set({ nextCheckInOn: today() });
    await member("POST", `${path}/check-ins`, { cookie, body: { state: "stuck", note: "No time" } });
    const checked = await member("POST", `${path}/check-ins`, {
      cookie: lead.cookie,
      body: { state: "on_track", note: "" },
    });
    expect(checked.body).toMatchObject({
      nextCheckInOn: addDays(today(), 14),
      lastCheckIn: { state: "on_track" },
      checkIns: [
        { state: "on_track", note: null, author: { name: "Lead" } },
        { state: "stuck", note: "No time", author: { name: "Colleague" } },
      ],
    });
    const finish = { status: "done", outcome: "partly", learning: "Start small" };
    const done = await member("POST", `${path}/finish`, { cookie, body: finish });
    expect(done.body).toMatchObject({ ...finish, nextCheckInOn: null });
    for (const [method, route, body] of [
      ["PATCH", "", { goal: "Late" }],
      ["POST", "/check-ins", { state: "stuck", note: null }],
      ["POST", "/finish", { status: "stopped", learning: null }],
    ] as const)
      expect((await member(method, path + route, { cookie, body })).body.error.code).toBe("run_finished");
    expect(await actions()).toEqual(["experiment.started", "experiment.finished"]);
    expect((await start(cookie, experimentId, lead.id)).status).toBe(201);
    const list = await member("GET", "/api/v1/runs", { cookie });
    expect(list.body.runs.map((run: { status: string }) => run.status)).toEqual(["running", "done"]);
  });

  it("start once per experiment, even at the same time", async () => {
    const { lead, colleague } = await team();
    const { id } = await experiment();
    const results = await Promise.all([
      start(lead.cookie, id, lead.id),
      start(colleague.cookie, id, lead.id),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(results.find((result) => result.status === 409)!.body.error.code).toBe("already_running");
  });

  it("need a published experiment and an owner who has joined the organization", async () => {
    const [mine, theirs] = [await team(), await team()];
    const { id } = await experiment();
    const { cookie } = mine.lead;
    expect((await start(cookie, (await experiment(false)).id, mine.lead.id)).status).toBe(404);
    expect((await start(cookie, id, theirs.lead.id)).status).toBe(422);
    const invited = await person(mine.organization.id, "member", { joinedAt: null });
    expect((await start(cookie, id, invited.id)).status).toBe(422);
    const run = await start(cookie, id, mine.lead.id);
    const path = `/api/v1/runs/${run.body.id}`;
    const patch = await member("PATCH", path, { cookie, body: { ownerId: theirs.lead.id } });
    expect(patch.status).toBe(422);
  });

  it("are hidden from other organizations and read-only when paused", async () => {
    const [mine, theirs] = [await team(), await team()];
    const run = await start(mine.lead.cookie, (await experiment()).id, mine.lead.id);
    const requests = [
      ["PATCH", "", { goal: "x" }],
      ["POST", "/check-ins", { state: "stuck", note: null }],
      ["POST", "/finish", { status: "stopped", learning: null }],
    ] as const;
    const path = `/api/v1/runs/${run.body.id}`;
    expect((await member("GET", path, { cookie: theirs.lead.cookie })).status).toBe(404);
    for (const [method, route, body] of requests)
      expect((await member(method, path + route, { cookie: theirs.lead.cookie, body })).status).toBe(404);
    await pause(mine.organization.id);
    for (const [method, route, body] of requests)
      expect((await member(method, path + route, { cookie: mine.lead.cookie, body })).status).toBe(403);
    expect((await member("GET", path, { cookie: mine.lead.cookie })).status).toBe(200);
  });

  it("remind their owner once per check-in", async () => {
    const [mine, paused, quiet] = [await team(), await team(), await team()];
    const { id } = await experiment();
    for (const { lead } of [mine, paused, quiet]) await start(lead.cookie, id, lead.id);
    await remindCheckIns();
    expect(await getDb().$count(emails)).toBe(0);
    await pause(paused.organization.id);
    await getDb().update(users).set({ emailReminders: false }).where(eq(users.id, quiet.lead.id));
    const due = (day: string) => getDb().update(runs).set({ nextCheckInOn: day });
    await due(addDays(today(), -1));
    await Promise.all([remindCheckIns(), remindCheckIns()]);
    await remindCheckIns();
    expect(await getDb().select().from(emails)).toMatchObject([{ kind: "check_in", userId: mine.lead.id }]);
    await due(today());
    await remindCheckIns();
    expect(await getDb().$count(emails)).toBe(2);
  });
});

describe("the team", () => {
  it("shows only leads who has submitted", async () => {
    const { organization, lead, colleague } = await team();
    await person(organization.id, "member", { joinedAt: null, name: "" });
    const list = async (cookie: string) => (await member("GET", "/api/v1/team", { cookie })).body;
    const answered = (body: { members: { answered: boolean | null }[] }) =>
      body.members.map((one) => one.answered);
    expect(answered(await list(lead.cookie))).toEqual([null, null, null]);
    const [round] = await getDb()
      .insert(rounds)
      .values({ organizationId: organization.id, number: 1, statements: [], dueOn: today() })
      .returning();
    await getDb()
      .insert(submissions)
      .values([
        { roundId: round!.id, userId: colleague.id, submittedAt: new Date() },
        { roundId: round!.id, userId: lead.id },
      ]);
    const body = await list(lead.cookie);
    expect(body).toMatchObject({
      seats: 10,
      members: [{ name: "Colleague" }, { name: "Lead" }, { status: "invited" }],
    });
    expect(answered(body)).toEqual([true, false, false]);
    expect(answered(await list(colleague.cookie))).toEqual([null, null, null]);
    // A lead who gives up the role stops seeing it at once.
    await person(organization.id, "lead");
    const demoted = await member("PATCH", `/api/v1/team/${lead.id}`, {
      cookie: lead.cookie,
      body: { role: "member" },
    });
    expect(answered(demoted.body)).toEqual([null, null, null, null]);
  });

  it("grows up to its seats", async () => {
    const { lead } = await team({ seats: 4 });
    const invite = (...addresses: string[]) =>
      member("POST", "/api/v1/team", { cookie: lead.cookie, body: { emails: addresses } });
    const first = await invite("One@example.org", "one@example.org");
    expect([first.status, first.body.members.length]).toEqual([201, 3]);
    expect((await invite("one@example.org")).body.error.code).toBe("email_taken");
    expect((await invite("two@example.org", "three@example.org")).body.error.code).toBe("no_seats");
    const { id } = first.body.members.find((one: { email: string }) => one.email === "one@example.org");
    expect((await member("POST", `/api/v1/team/${id}/resend`, { cookie: lead.cookie })).status).toBe(200);
    expect(await getDb().$count(emails)).toBe(2);
  });

  it("is changed by leads only, and only in their own organization", async () => {
    const [mine, theirs] = [await team(), await team()];
    const requests = (id: string, cookie: string) =>
      Promise.all([
        member("POST", `/api/v1/team/${id}/resend`, { cookie }),
        member("PATCH", `/api/v1/team/${id}`, { cookie, body: { role: "lead" } }),
        member("DELETE", `/api/v1/team/${id}`, { cookie }),
      ]);
    const status = async (id: string, cookie: string) =>
      (await requests(id, cookie)).map((response) => response.status);
    expect(await status(mine.colleague.id, theirs.lead.cookie)).toEqual([404, 404, 404]);
    expect(await status(mine.lead.id, mine.colleague.cookie)).toEqual([403, 403, 403]);
    const body = { emails: ["new@example.org"] };
    const invite = (cookie: string) => member("POST", "/api/v1/team", { cookie, body });
    expect((await invite(mine.colleague.cookie)).status).toBe(403);
    await pause(mine.organization.id);
    expect((await invite(mine.lead.cookie)).body.error.code).toBe("membership_inactive");
    expect(await status(mine.colleague.id, mine.lead.cookie)).toEqual([403, 403, 403]);
    expect(await getDb().$count(users)).toBe(4);
  });

  it("keeps a lead", async () => {
    const { lead } = await team();
    const path = `/api/v1/team/${lead.id}`;
    const { cookie } = lead;
    expect((await member("DELETE", path, { cookie })).body.error.code).toBe("last_lead");
    const demote = await member("PATCH", path, { cookie, body: { role: "member" } });
    expect(demote.body.error.code).toBe("last_lead");
  });

  it("lets a lead leave when there is another one", async () => {
    const { organization, lead } = await team();
    await createUser({ organizationId: organization.id, role: "lead" });
    const left = await member("DELETE", `/api/v1/team/${lead.id}`, { cookie: lead.cookie });
    expect(left.status).toBeLessThan(300);
    expect(await getDb().$count(users, eq(users.id, lead.id))).toBe(0);
    const [entry] = await getDb().select().from(auditLog).where(eq(auditLog.action, "member.removed"));
    expect(entry).toMatchObject({ actorId: null, actorName: lead.name });
  });
});

describe("messages to Meldgrove", () => {
  const write = (cookie: string, path = "", body: object = { subject: "Help", body: "Secret text" }) =>
    member("POST", `/api/v1/support${path}`, { cookie, body });
  const unread = async (cookie: string) =>
    (await member("GET", "/api/v1/support", { cookie })).body.threads.map(
      (one: { unread: boolean }) => one.unread,
    );

  it("go back and forth, and show what is new", async () => {
    const { colleague } = await team();
    const { cookie } = colleague;
    const created = await write(cookie);
    expect(created.body).toMatchObject({
      subject: "Help",
      status: "open",
      unread: false,
      messages: [{ author: "Colleague", from: "member", body: "Secret text" }],
    });
    const threadId = created.body.id;
    expect(await unread(cookie)).toEqual([false]);
    const admin = await createUser({ adminRole: "admin", name: "Admin" });
    await getDb().transaction((tx) =>
      addMessage(tx, { threadId, author: admin, fromAdmin: true, body: "Hi" }),
    );
    await getDb().update(supportThreads).set({ status: "closed" });
    expect(await unread(cookie)).toEqual([true]);
    const read = await member("GET", `/api/v1/support/${threadId}`, { cookie });
    expect(read.body).toMatchObject({ status: "closed", unread: false, messages: [{}, { from: "admin" }] });
    expect(await unread(cookie)).toEqual([false]);
    const answered = await write(cookie, `/${threadId}/messages`, { body: "Thanks" });
    expect(answered.body).toMatchObject({ status: "open", messages: [{}, {}, { body: "Thanks" }] });
    expect(answered.body.updatedAt > created.body.updatedAt).toBe(true);
    const log = await getDb().select().from(auditLog);
    expect(log.map((row) => [row.action, row.subject])).toEqual(
      Array(2).fill(["support.message_sent", null]),
    );
  });

  it("still work while the membership is paused", async () => {
    const { organization, lead } = await team();
    await pause(organization.id);
    const { status, body } = await write(lead.cookie);
    expect(status).toBe(201);
    expect((await write(lead.cookie, `/${body.id}/messages`, { body: "More" })).status).toBe(201);
  });

  it("belong to one person, not to the organization", async () => {
    const { lead, colleague } = await team();
    const { id } = (await write(colleague.cookie)).body;
    expect((await member("GET", "/api/v1/support", { cookie: lead.cookie })).body.threads).toEqual([]);
    expect((await member("GET", `/api/v1/support/${id}`, { cookie: lead.cookie })).status).toBe(404);
    expect((await write(lead.cookie, `/${id}/messages`, { body: "x" })).status).toBe(404);
  });
});
