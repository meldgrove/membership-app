import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { InboxItem } from "@membership/shared/api/admin";
import { addDays, today } from "../../core/dates";
import { getDb } from "../../db/client";
import { emails, inboxItems, supportMessages, supportThreads, users } from "../../db/schema";
import { refreshInbox } from "../../services/inbox";
import { addMessage } from "../../services/support";
import { admin, createOrganization, createUser, resetDatabase } from "../../test/helpers";
import { createRun, openRound, signIn } from "./test-data";

let cookie: string;
let me: { id: string };
beforeEach(async () => {
  await resetDatabase();
  ({ cookie, user: me } = await signIn("admin"));
});

const api = (method: string, path: string, body?: unknown) =>
  admin(method, `/api/v1${path}`, { cookie, body });
const inbox = async (query = "status=open") => (await api("GET", `/inbox?${query}`)).body;
const items = async (query?: string): Promise<InboxItem[]> => (await inbox(query)).items;
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

async function invitation(days = 8) {
  const organization = await createOrganization();
  const user = await createUser({
    organizationId: organization.id,
    joinedAt: null,
    invitedAt: daysAgo(days),
  });
  return { organization, user };
}

describe("reasons", () => {
  it("finds each type once, with what the text needs", async () => {
    const organization = await createOrganization({ membershipEnd: addDays(today(), 60) });
    const person = await createUser({ organizationId: organization.id });
    await createUser({ organizationId: organization.id });
    await createUser({ organizationId: organization.id, joinedAt: null, invitedAt: daysAgo(7) });
    await openRound(organization.id, [person.id], 5);
    await createRun(organization.id, { state: "stuck", ownerId: person.id });
    await createRun(organization.id, { nextCheckInOn: addDays(today(), -14) });
    await getDb().insert(emails).values({
      kind: "invitation",
      userId: person.id,
      recipient: person.email,
      subject: "",
      text: "",
      html: "",
      status: "failed",
      lastError: "550",
    });
    const [thread] = await getDb()
      .insert(supportThreads)
      .values({ userId: person.id, subject: "Help" })
      .returning();
    await getDb()
      .insert(supportMessages)
      .values({ threadId: thread!.id, authorName: "P", fromAdmin: false, body: `a\n\nb ${"x".repeat(300)}` });

    await refreshInbox();
    await refreshInbox();
    const { items: found, total, counts, types } = await inbox();
    expect(total).toBe(7);
    expect(counts).toEqual({ open: 7, snoozed: 0, done: 0 });
    expect(types).toEqual({
      message: 1,
      invitation_unanswered: 1,
      low_participation: 1,
      experiment_stuck: 2,
      membership_ending: 1,
      email_failed: 1,
    });
    const data = (type: string) =>
      found.filter((item: InboxItem) => item.type === type).map((item: InboxItem) => item.data);
    expect(data("message")[0]).toMatchObject({
      subject: "Help",
      excerpt: expect.stringMatching(/^a b x+ …$/),
    });
    expect(data("invitation_unanswered")).toEqual([{ days: 7 }]);
    expect(data("low_participation")).toEqual([
      { number: 1, respondents: 1, invited: 3, dueOn: addDays(today(), 5) },
    ]);
    expect(
      data("experiment_stuck")
        .map((row: { reason: string }) => row.reason)
        .sort(),
    ).toEqual(["overdue", "stuck"]);
    expect(data("membership_ending")).toEqual([{ endsOn: addDays(today(), 60) }]);
    expect(data("email_failed")).toEqual([{ kind: "invitation", recipient: person.email, error: "550" }]);
    const message = found.find((item: InboxItem) => item.type === "message");
    expect(message).toMatchObject({
      href: `/support/${thread!.id}`,
      organization: { id: organization.id },
      person: { id: person.id },
      assignee: null,
    });
  });

  it("leaves out what needs nobody", async () => {
    const paused = await createOrganization({ paused: true, membershipEnd: addDays(today(), 5) });
    const person = await createUser({ organizationId: paused.id });
    await createUser({ organizationId: paused.id, joinedAt: null, invitedAt: daysAgo(30) });
    await openRound(paused.id, []);
    await createRun(paused.id, { state: "stuck" });

    const active = await createOrganization({ membershipEnd: addDays(today(), 61) });
    const [one] = [
      await createUser({ organizationId: active.id }),
      await createUser({ organizationId: active.id }),
    ];
    await openRound(active.id, [one.id]);
    await createUser({ joinedAt: null, invitedAt: daysAgo(30), adminRole: "admin" });
    await createRun(active.id, { state: "on_track", nextCheckInOn: addDays(today(), -13) });
    const email = { recipient: "x@example.org", subject: "", text: "", html: "", status: "failed" as const };
    await getDb()
      .insert(emails)
      .values([
        { ...email, kind: "invitation", createdAt: daysAgo(15), userId: person.id },
        { ...email, kind: "sign_in_code", lastError: "expired before it could be sent" },
      ]);
    await refreshInbox();
    expect(await items()).toEqual([]);
  });
});

describe("over time", () => {
  it("settles an item whose reason is gone", async () => {
    const { user } = await invitation();
    await refreshInbox();
    const [item] = await items();
    await getDb().update(users).set({ joinedAt: new Date() }).where(eq(users.id, user.id));
    await refreshInbox();
    expect(await items()).toEqual([]);
    expect(await items("status=done")).toMatchObject([{ id: item!.id, status: "done", doneBy: null }]);
  });

  it("leaves done what an admin finished, until it happens anew", async () => {
    const { user } = await invitation();
    await refreshInbox();
    const [item] = await items();
    const done = await api("PATCH", `/inbox/${item!.id}`, { status: "done" });
    expect(done.body).toMatchObject({ status: "done", doneBy: "Ada Admin" });
    await refreshInbox();
    expect(await items()).toEqual([]);
    await getDb()
      .update(users)
      .set({ invitedAt: daysAgo(7.5) })
      .where(eq(users.id, user.id));
    await refreshInbox();
    const [again] = await items();
    expect(again!.id).not.toBe(item!.id);
    expect((await inbox()).counts).toEqual({ open: 1, snoozed: 0, done: 1 });
  });

  it("opens an item that settled itself when its reason returns", async () => {
    const { organization } = await invitation();
    await refreshInbox();
    const [item] = await items();
    const path = `/organizations/${organization.id}`;
    await api("PATCH", path, { paused: true });
    expect(await items()).toEqual([]);
    await api("PATCH", path, { paused: false });
    expect(await items()).toMatchObject([{ id: item!.id, doneAt: null }]);
  });

  it("brings a snoozed item back on its day", async () => {
    await invitation();
    await refreshInbox();
    const [item] = await items();
    const path = `/inbox/${item!.id}`;
    expect((await api("PATCH", path, { status: "snoozed", until: today() })).status).toBe(422);
    const until = addDays(today(), 1);
    expect((await api("PATCH", path, { status: "snoozed", until })).body).toMatchObject({
      status: "snoozed",
      snoozedUntil: until,
    });
    await refreshInbox();
    expect(await items()).toEqual([]);
    await getDb().update(inboxItems).set({ snoozedUntil: today() });
    await refreshInbox();
    expect(await items()).toMatchObject([{ id: item!.id, status: "open", snoozedUntil: null }]);
  });

  it("survives parallel runs", async () => {
    await invitation();
    await Promise.all([refreshInbox(), refreshInbox(), refreshInbox()]);
    expect(await items()).toHaveLength(1);
  });
});

it("assigns items to admins only, and filters without changing the counts", async () => {
  const { user } = await invitation(9);
  await invitation(8);
  await refreshInbox();
  const [first] = await items();
  const path = `/inbox/${first!.id}`;
  expect((await api("PATCH", path, { assigneeId: user.id })).status).toBe(422);
  expect((await api("PATCH", path, { assigneeId: me.id })).body.assignee).toEqual({
    id: me.id,
    name: "Ada Admin",
  });
  expect(await inbox("mine=true")).toMatchObject({ total: 1, counts: { open: 2 } });
  expect(await inbox("mine=false")).toMatchObject({ total: 2 });
  expect(await inbox("type=message")).toMatchObject({ total: 0, types: { invitation_unanswered: 2 } });
  expect((await api("PATCH", path, { assigneeId: null })).body.assignee).toBeNull();
});

describe("messages", () => {
  async function thread() {
    const organization = await createOrganization();
    const person = await createUser({ organizationId: organization.id, name: "Kim", locale: "en" });
    const [row] = await getDb()
      .insert(supportThreads)
      .values({ userId: person.id, subject: "Seats" })
      .returning();
    const write = (body: string) =>
      getDb().transaction((tx) =>
        addMessage(tx, { threadId: row!.id, author: person, fromAdmin: false, body }),
      );
    await write("How many are left?");
    await refreshInbox();
    return { id: row!.id, person, organization, write };
  }

  it("sends a reply, settles the item and starts anew with the next message", async () => {
    const { id, person, write } = await thread();
    expect(await items()).toMatchObject([{ type: "message", data: { excerpt: "How many are left?" } }]);
    const { status, body } = await api("POST", `/support/${id}/messages`, { body: "Four <b>seats</b>." });
    expect(status).toBe(201);
    expect(body).toMatchObject({
      subject: "Seats",
      status: "open",
      person: { id: person.id, name: "Kim" },
      messages: [
        { author: "Kim", from: "member" },
        { author: "Ada Admin", from: "admin", body: "Four <b>seats</b>." },
      ],
    });
    const [email] = await getDb().select().from(emails);
    expect(email).toMatchObject({ kind: "support_reply", recipient: person.email });
    expect(email!.subject).toContain("Reply to");
    expect(email!.text).toContain(`http://localhost:5180/support/${id}`);
    expect(email!.html).not.toContain("<b>");
    expect(await items()).toEqual([]);
    await write("Thanks! And next year?");
    await refreshInbox();
    expect(await items()).toHaveLength(1);
  });

  it("settles when closed and returns when opened again", async () => {
    const { id, organization } = await thread();
    expect((await api("PATCH", `/support/${id}`, { status: "closed" })).body.status).toBe("closed");
    expect(await items()).toEqual([]);
    await api("PATCH", `/support/${id}`, { status: "open" });
    expect(await items()).toHaveLength(1);
    const detail = await api("GET", `/organizations/${organization.id}`);
    expect(detail.body.threads).toMatchObject([{ id, status: "open" }]);
  });
});

it("settles an unanswered invitation when it is sent again", async () => {
  const { user } = await invitation();
  await refreshInbox();
  expect((await api("POST", `/members/${user.id}/resend`)).status).toBe(200);
  expect(await items()).toEqual([]);
  await getDb().update(users).set({ joinedAt: new Date() }).where(eq(users.id, user.id));
  expect((await api("POST", `/members/${user.id}/resend`)).status).toBe(409);
});
