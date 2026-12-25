import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { MemberRole } from "@membership/shared/roles";
import { addDays, addMonths, today } from "../../core/dates";
import { putSettings } from "../../core/settings";
import { getDb } from "../../db/client";
import {
  answers,
  auditLog,
  emails,
  organizations,
  rounds,
  statements,
  submissions,
  users,
} from "../../db/schema";
import { closeDueRounds, openDueRounds, remindRounds } from "../../services/round-jobs";
import {
  createOrganization,
  createStatements,
  createUser,
  member,
  memberCookie,
  resetDatabase,
} from "../../test/helpers";

beforeEach(async () => {
  await resetDatabase();
  await createStatements();
});

type Client = { id: string; cookie: string };

async function person(organizationId: string, role: MemberRole = "member", values = {}): Promise<Client> {
  const user = await createUser({ organizationId, role, ...values });
  return { id: user.id, cookie: await memberCookie(user.id) };
}
/** An organization with a lead and some members. */
async function team(size: number, values: Parameters<typeof createOrganization>[0] = {}) {
  const organization = await createOrganization(values);
  const people = [await person(organization.id, "lead")];
  while (people.length < size) people.push(await person(organization.id));
  return { organization, people, lead: people[0]! };
}
async function open(lead: Client): Promise<string> {
  const { status, body } = await member("POST", "/api/v1/rounds", { cookie: lead.cookie });
  expect(status).toBe(201);
  return body.id;
}
/** Saves every answer straight to the database, as if typed in before. */
async function answerAll(roundId: string, client: Client, value: number | null = 3) {
  const [round] = await getDb().select().from(rounds).where(eq(rounds.id, roundId));
  const [submission] = await getDb().insert(submissions).values({ roundId, userId: client.id }).returning();
  await getDb()
    .insert(answers)
    .values(round!.statements.map(({ id }) => ({ submissionId: submission!.id, statementId: id, value })));
}
const submit = (roundId: string, { cookie }: Client) =>
  member("POST", `/api/v1/rounds/${roundId}/submit`, { cookie });
async function answerAndSubmit(roundId: string, clients: Client[], value?: number) {
  for (const client of clients) {
    await answerAll(roundId, client, value);
    await submit(roundId, client);
  }
}
const emailsOf = async (kind: string) =>
  (await getDb().select().from(emails).where(eq(emails.kind, kind))).map((email) => email.userId);
const roundOf = async (id: string) => (await getDb().select().from(rounds).where(eq(rounds.id, id)))[0]!;

describe("opening a round", () => {
  it("copies the active statements in order and emails everyone who joined", async () => {
    const { organization, lead, people } = await team(2);
    await person(organization.id, "member", { joinedAt: null });
    await person(organization.id, "member", { emailReminders: false });
    const [off] = await getDb().select().from(statements).where(eq(statements.dimension, "people"));
    await getDb().update(statements).set({ active: false }).where(eq(statements.id, off!.id));

    const { body } = await member("POST", "/api/v1/rounds", { cookie: lead.cookie });
    expect(body).toMatchObject({ number: 1, status: "open", respondents: 0, invited: 4, mine: "none" });
    expect(body.dueOn).toBe(addDays(today(), 21));
    const { statements: copy } = await roundOf(body.id);
    expect(copy).toHaveLength(13);
    expect(copy.slice(0, 3).map((one) => one.text.en)).toEqual([
      "direction 1 en",
      "direction 2 en",
      "execution 1 en",
    ]);
    expect(await emailsOf("round_opened")).toEqual([people[1]!.id]);
  });

  it("opens only one when two leads are equally fast", async () => {
    const { organization, lead } = await team(2);
    const other = await person(organization.id, "lead");
    const results = await Promise.all(
      [lead, other].map(({ cookie }) => member("POST", "/api/v1/rounds", { cookie })),
    );
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(results.find((result) => result.status === 409)!.body.error.code).toBe("round_open");
  });

  it("is for leads of active memberships, and needs statements", async () => {
    const { lead, people } = await team(3);
    expect((await member("POST", "/api/v1/rounds", { cookie: people[1]!.cookie })).status).toBe(403);
    const ended = await team(1, { membershipEnd: addDays(today(), -1) });
    const refused = await member("POST", "/api/v1/rounds", { cookie: ended.lead.cookie });
    expect(refused.body.error.code).toBe("membership_inactive");
    await getDb().update(statements).set({ active: false });
    expect((await member("POST", "/api/v1/rounds", { cookie: lead.cookie })).body.error.code).toBe(
      "no_statements",
    );
  });

  it("needs three people, invited ones included", async () => {
    const { organization, lead } = await team(2);
    const start = () => member("POST", "/api/v1/rounds", { cookie: lead.cookie });
    expect((await start()).body.error.code).toBe("too_few_people");
    await person(organization.id, "member", { joinedAt: null });
    expect((await member("GET", "/api/v1/rounds", { cookie: lead.cookie })).body.people).toBe(3);
    expect((await start()).status).toBe(201);
  });
});

describe("answering", () => {
  it("saves, changes and submits my own answers only", async () => {
    const { lead, people } = await team(3);
    const id = await open(lead);
    const path = `/api/v1/rounds/${id}`;
    const { cookie } = people[1]!;
    const { body: blank } = await member("GET", `${path}/questionnaire`, { cookie });
    expect(blank).toMatchObject({ answers: {}, submittedAt: null, round: { mine: "none" } });
    const save = (statementId: string, value: number | null) =>
      member("PUT", `${path}/answers`, { cookie, body: { statementId, value } });
    const ids: string[] = blank.statements.map((one: { id: string }) => one.id);
    await save(ids[0]!, 2);
    expect((await save(ids[0]!, 4)).body.answered).toBe(1);
    expect((await save(ids[1]!, null)).body.answered).toBe(2);
    expect((await save(crypto.randomUUID(), 4)).status).toBe(422);
    expect((await save(ids[0]!, 6)).status).toBe(422);
    expect((await submit(id, people[1]!)).status).toBe(422);
    const own = await member("GET", `${path}/questionnaire`, { cookie });
    expect(own.body).toMatchObject({ answers: { [ids[0]!]: 4, [ids[1]!]: null }, round: { mine: "draft" } });
    const others = await member("GET", `${path}/questionnaire`, { cookie: lead.cookie });
    expect(others.body.answers).toEqual({});

    await Promise.all(ids.map((one) => save(one, 5)));
    expect((await submit(id, people[1]!)).body.round).toMatchObject({ mine: "submitted", status: "open" });
    expect((await save(ids[0]!, 1)).body.error.code).toBe("already_submitted");
    expect((await submit(id, people[1]!)).body.error.code).toBe("already_submitted");
  });

  it("lets someone who joined later take part", async () => {
    const { organization, lead } = await team(3);
    const id = await open(lead);
    const late = await person(organization.id);
    await answerAll(id, late);
    expect((await submit(id, late)).status).toBe(200);
  });

  it("hides another organization's round", async () => {
    const id = await open((await team(3)).lead);
    const { cookie } = (await team(1)).lead;
    const body = { statementId: crypto.randomUUID(), value: 1 };
    for (const [method, path, data] of [
      ["GET", "questionnaire", undefined],
      ["PUT", "answers", body],
      ["POST", "submit", undefined],
      ["POST", "close", undefined],
    ] as const)
      expect((await member(method, `/api/v1/rounds/${id}/${path}`, { cookie, body: data })).status).toBe(404);
    expect((await member("GET", "/api/v1/rounds", { cookie })).body.rounds).toEqual([]);
  });

  it("is read-only while the membership is paused", async () => {
    const { organization, lead } = await team(3);
    const id = await open(lead);
    await answerAll(id, lead);
    await getDb().update(organizations).set({ paused: true }).where(eq(organizations.id, organization.id));
    expect((await submit(id, lead)).status).toBe(403);
    const save = await member("PUT", `/api/v1/rounds/${id}/answers`, { cookie: lead.cookie, body: {} });
    expect(save.status).toBe(403);
    const read = await member("GET", `/api/v1/rounds/${id}/questionnaire`, { cookie: lead.cookie });
    expect(read.status).toBe(200);
    const home = await member("GET", "/api/v1/home", { cookie: lead.cookie });
    expect(home.body).toMatchObject({ tasks: [], openRound: { id } });
  });
});

describe("closing", () => {
  it("closes once when the last people submit at the same time", async () => {
    const { lead, people } = await team(6);
    const id = await open(lead);
    for (const client of people) await answerAll(id, client, 4);
    const results = await Promise.all(people.map((client) => submit(id, client)));
    expect(results.map((result) => result.status)).toEqual(Array(6).fill(200));
    const round = await roundOf(id);
    expect(round).toMatchObject({ invited: 6, results: { respondents: 6 } });
    expect(round.results!.dimensions.people).toEqual({ score: 4, answers: 12, unsure: 0 });
    expect(await emailsOf("results_ready")).toHaveLength(6);
    const log = await getDb().select().from(auditLog).where(eq(auditLog.action, "round.closed"));
    expect(log).toMatchObject([{ category: "system", actorName: null, subject: "#1" }]);
  });

  it("waits for invited people who never signed in", async () => {
    const { organization, lead, people } = await team(3);
    await person(organization.id, "member", { joinedAt: null });
    const id = await open(lead);
    await answerAndSubmit(id, people);
    const { body } = await member("GET", "/api/v1/rounds", { cookie: lead.cookie });
    expect(body.rounds).toMatchObject([{ status: "open", respondents: 3, invited: 4 }]);
  });

  it("closes early without counting drafts, and deletes them", async () => {
    const { lead, people } = await team(5);
    const id = await open(lead);
    const close = (client: Client) => member("POST", `/api/v1/rounds/${id}/close`, { cookie: client.cookie });
    await answerAll(id, people[1]!, 1);
    await answerAndSubmit(id, [lead, people[2]!], 5);
    expect((await close(lead)).body.error.code).toBe("too_few_answers");
    expect((await close(people[1]!)).status).toBe(403);
    await answerAndSubmit(id, [people[3]!], 5);
    const { body } = await close(lead);
    expect(body).toMatchObject({ status: "closed", respondents: 3, invited: 5 });
    expect((await roundOf(id)).results).toMatchObject({
      dimensions: { people: { score: 5, answers: 6 } },
    });
    expect(await getDb().$count(submissions)).toBe(3);
    expect((await submit(id, people[1]!)).body.error.code).toBe("round_closed");
    expect((await close(lead)).body.error.code).toBe("round_closed");
  });

  it("never loses or half-counts an answer that races the close", async () => {
    const { lead, people } = await team(5);
    const id = await open(lead);
    await answerAndSubmit(id, people.slice(0, 3));
    await answerAll(id, people[3]!);
    const [closed, submitted, saved] = await Promise.all([
      member("POST", `/api/v1/rounds/${id}/close`, { cookie: lead.cookie }),
      submit(id, people[3]!),
      member("PUT", `/api/v1/rounds/${id}/answers`, {
        cookie: people[4]!.cookie,
        body: { statementId: (await roundOf(id)).statements[0]!.id, value: 1 },
      }),
    ]);
    expect(closed!.status).toBe(200);
    expect([200, 409]).toContain(submitted!.status);
    expect([200, 409]).toContain(saved!.status);
    const counted = submitted!.status === 200 ? 4 : 3;
    expect((await roundOf(id)).results!.respondents).toBe(counted);
    expect(await getDb().$count(submissions)).toBe(counted);
  });

  it("closes when the last person it waited for is removed, and keeps results after people leave", async () => {
    const { lead, people } = await team(4);
    const id = await open(lead);
    await answerAndSubmit(id, people.slice(0, 3));
    const remove = (client: Client) => member("DELETE", `/api/v1/team/${client.id}`, { cookie: lead.cookie });
    expect((await remove(people[3]!)).body.members).toHaveLength(3);
    await remove(people[1]!);
    const { body } = await member("GET", "/api/v1/rounds", { cookie: lead.cookie });
    expect(body.rounds).toMatchObject([{ id, status: "closed", respondents: 3, invited: 3 }]);
    // Two people are left: the next round would not open.
    expect(body.nextRoundOn).toBeNull();
  });

  it("logs who took part, never an answer", async () => {
    const { lead, people } = await team(3);
    const id = await open(lead);
    await answerAndSubmit(id, people);
    const log = await getDb().select().from(auditLog).orderBy(auditLog.id);
    expect(log.map((row) => [row.action, row.actorName, row.subject])).toEqual([
      ["round.opened", "Test Person", "#1"],
      ...Array(3).fill(["answers.submitted", "Test Person", "#1"]),
      ["round.closed", null, "#1"],
    ]);
  });
});

describe("the jobs", () => {
  const change = (id: string, values: Partial<typeof rounds.$inferInsert>) =>
    getDb().update(rounds).set(values).where(eq(rounds.id, id));

  it("close overdue rounds with enough answers and extend the others", async () => {
    const [answered, few, current] = [await team(4), await team(4), await team(3)];
    const ids = [await open(answered.lead), await open(few.lead), await open(current.lead)];
    await answerAndSubmit(ids[0]!, answered.people.slice(0, 3));
    await answerAndSubmit(ids[1]!, few.people.slice(0, 2));
    const yesterday = addDays(today(), -1);
    for (const id of ids.slice(0, 2)) await change(id, { dueOn: yesterday, remindedAt: new Date() });
    await change(ids[2]!, { dueOn: today() });
    await Promise.all([closeDueRounds(), closeDueRounds()]);
    await closeDueRounds();
    expect((await roundOf(ids[0]!)).closedAt).not.toBeNull();
    expect(await roundOf(ids[1]!)).toMatchObject({
      closedAt: null,
      dueOn: addDays(yesterday, 21),
      remindedAt: null,
    });
    expect(await roundOf(ids[2]!)).toMatchObject({ closedAt: null, dueOn: today() });
    expect(await emailsOf("results_ready")).toHaveLength(4);
  });

  it("open the next round of active organizations once, and never a first one", async () => {
    await putSettings(getDb(), { roundEveryMonths: 2, roundDays: 10 });
    await team(1);
    const finished = async (values: Parameters<typeof team>[1], openedOn: string) => {
      const { organization, lead, people } = await team(3, values);
      const id = await open(lead);
      await answerAndSubmit(id, people);
      await change(id, { openedAt: new Date(`${openedOn}T10:00:00Z`) });
      return organization.id;
    };
    const old = addMonths(today(), -3);
    const due = await finished({}, old);
    const soon = await finished({}, addDays(today(), -5));
    await finished({}, old).then((id) =>
      getDb().update(organizations).set({ paused: true }).where(eq(organizations.id, id)),
    );
    const shrunk = await finished({}, old);
    const [gone] = await getDb().select().from(users).where(eq(users.organizationId, shrunk));
    await getDb().delete(users).where(eq(users.id, gone!.id));
    await Promise.all([openDueRounds(), openDueRounds()]);
    await openDueRounds();
    const second = await getDb().select().from(rounds).where(eq(rounds.number, 2));
    expect(second).toMatchObject([{ organizationId: due, dueOn: addDays(today(), 10) }]);
    const [member2] = await getDb().select().from(users).where(eq(users.organizationId, soon));
    const { body } = await member("GET", "/api/v1/rounds", { cookie: await memberCookie(member2!.id) });
    expect(body.nextRoundOn).toBe(addMonths(addDays(today(), -5), 2));
  });

  it("remind only people who have not submitted, once", async () => {
    const { organization, lead, people } = await team(3);
    await person(organization.id, "member", { joinedAt: null });
    await person(organization.id, "member", { emailReminders: false });
    const id = await open(lead);
    await answerAll(id, lead);
    await submit(id, lead);
    await remindRounds();
    expect(await emailsOf("round_reminder")).toEqual([]);
    await change(id, { dueOn: addDays(today(), 3) });
    await Promise.all([remindRounds(), remindRounds()]);
    await remindRounds();
    expect((await emailsOf("round_reminder")).sort()).toEqual([people[1]!.id, people[2]!.id].sort());
  });

  it("go on when one organization fails", async () => {
    const [broken, fine] = [await team(3), await team(3)];
    for (const { lead, people } of [broken, fine]) {
      const id = await open(lead);
      await getDb()
        .insert(submissions)
        .values(people.map((one) => ({ roundId: id, userId: one.id, submittedAt: new Date() })));
      await change(id, { dueOn: addDays(today(), -1) });
    }
    // A copy that cannot be read makes this organization's round fail.
    await getDb()
      .update(rounds)
      .set({ statements: "broken" as never })
      .where(eq(rounds.organizationId, broken.organization.id));
    await closeDueRounds();
    const state = async (organizationId: string) =>
      (await getDb().select().from(rounds).where(eq(rounds.organizationId, organizationId)))[0]!.closedAt;
    expect(await state(broken.organization.id)).toBeNull();
    expect(await state(fine.organization.id)).not.toBeNull();
  });
});
