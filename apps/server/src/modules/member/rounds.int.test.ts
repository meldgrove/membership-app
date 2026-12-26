import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MemberRole } from "@membership/shared/roles";
import type { Answer } from "@membership/shared/scoring";
import * as log from "../../core/audit";
import { addDays, addMonths, today } from "../../core/dates";
import { putSettings } from "../../core/settings";
import { getDb } from "../../db/client";
import { answers, auditLog, emails, organizations, rounds, statements } from "../../db/schema";
import { openDueRounds, remindRounds } from "../../services/round-jobs";
import {
  createOrganization,
  createStatements,
  createUser,
  member,
  memberCookie,
  resetDatabase,
  waitForLockWaiter,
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
/** Answers every statement straight in the database, as if typed in before. */
async function answerAll(roundId: string, value: number | null = 3) {
  const { statements: asked } = await roundOf(roundId);
  await getDb()
    .insert(answers)
    .values(asked.map(({ id }) => ({ roundId, statementId: id, value })));
}
const save = (roundId: string, { cookie }: Client, statementId: string, value: Answer) =>
  member("PUT", `/api/v1/rounds/${roundId}/answers`, { cookie, body: { statementId, value } });
const submit = (roundId: string, { cookie }: Client) =>
  member("POST", `/api/v1/rounds/${roundId}/submit`, { cookie });
const read = (roundId: string, { cookie }: Client) =>
  member("GET", `/api/v1/rounds/${roundId}/questionnaire`, { cookie });
/** Opens a round, answers it and sends the answers. */
async function finish(lead: Client, value?: number) {
  const id = await open(lead);
  await answerAll(id, value);
  expect((await submit(id, lead)).status).toBe(200);
  return id;
}
const emailsOf = async (kind: string) =>
  (await getDb().select().from(emails).where(eq(emails.kind, kind))).map((email) => email.userId);
const roundOf = async (id: string) => (await getDb().select().from(rounds).where(eq(rounds.id, id)))[0]!;

describe("opening a round", () => {
  it("copies the active statements in order and emails the other leads who joined", async () => {
    const { organization, lead } = await team(2);
    const second = await person(organization.id, "lead");
    await person(organization.id, "lead", { joinedAt: null });
    await person(organization.id, "lead", { emailReminders: false });
    const [off] = await getDb().select().from(statements).where(eq(statements.dimension, "people"));
    await getDb().update(statements).set({ active: false }).where(eq(statements.id, off!.id));

    const { body } = await member("POST", "/api/v1/rounds", { cookie: lead.cookie });
    expect(body).toMatchObject({ number: 1, status: "open", answered: 0, total: 13 });
    expect(body.dueOn).toBe(addDays(today(), 21));
    const { statements: copy } = await roundOf(body.id);
    expect(copy).toHaveLength(13);
    expect(copy.slice(0, 3).map((one) => one.text.en)).toEqual([
      "direction 1 en",
      "direction 2 en",
      "execution 1 en",
    ]);
    expect(await emailsOf("round_opened")).toEqual([second.id]);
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
});

describe("an organization of one person", () => {
  it("answers, sends and sees its results", async () => {
    const { lead } = await team(1);
    const id = await open(lead);
    const { statements: asked } = await roundOf(id);
    for (const { id: statementId, dimension } of asked)
      await save(id, lead, statementId, dimension === "people" ? "not_applicable" : 4);
    const { status, body } = await submit(id, lead);
    expect(status).toBe(200);
    expect(body.round).toMatchObject({ id, status: "closed", answered: 14, total: 14 });
    const results = await member("GET", "/api/v1/results", { cookie: lead.cookie });
    expect(results.body.rounds[0].scores).toMatchObject({ direction: 4, people: null });
    expect((await roundOf(id)).results!.dimensions.people).toEqual({
      score: null,
      answers: 0,
      unsure: 0,
      notApplicable: 2,
    });
    // Nobody else to tell.
    expect(await getDb().$count(emails)).toBe(0);
  });
});

describe("answering", () => {
  it("reports progress for the answers returned while another lead is saving", async () => {
    const { organization, lead } = await team(1);
    const other = await person(organization.id, "lead");
    const id = await open(lead);
    const { statements: asked } = await roundOf(id);
    for (const statement of asked) {
      const [saved, ...snapshots] = await Promise.all([
        save(id, lead, statement.id, 4),
        ...Array.from({ length: 5 }, () => read(id, other)),
      ]);
      expect(saved.status).toBe(200);
      for (const { body } of snapshots) expect(body.round.answered).toBe(Object.keys(body.answers).length);
    }
  });

  it("is shared by the leads, and the last change wins", async () => {
    const { organization, lead } = await team(1);
    const second = await person(organization.id, "lead");
    const id = await open(lead);
    const { body: blank } = await read(id, lead);
    expect(blank).toMatchObject({ answers: {}, round: { answered: 0, total: 14 } });
    const [one, two, three]: string[] = blank.statements.map((each: { id: string }) => each.id);
    await save(id, lead, one!, 2);
    expect((await save(id, second, one!, 4)).body.answered).toBe(1);
    await save(id, second, two!, null);
    expect((await save(id, lead, three!, "not_applicable")).body.answered).toBe(3);
    const answered = { [one!]: 4, [two!]: null, [three!]: "not_applicable" };
    for (const client of [lead, second])
      expect((await read(id, client)).body).toMatchObject({ answers: answered, round: { answered: 3 } });
    // A score replaces "doesn't apply", and the other way round.
    await save(id, lead, three!, 5);
    await save(id, lead, one!, "not_applicable");
    expect((await read(id, lead)).body.answers).toEqual({
      [one!]: "not_applicable",
      [two!]: null,
      [three!]: 5,
    });
  });

  it("refuses what is not an answer, and sending before the end", async () => {
    const { lead } = await team(1);
    const id = await open(lead);
    const [first] = (await roundOf(id)).statements;
    expect((await save(id, lead, crypto.randomUUID(), 4)).status).toBe(422);
    for (const wrong of [0, 6, 2.5, "other"])
      expect((await save(id, lead, first!.id, wrong as Answer)).status).toBe(422);
    await save(id, lead, first!.id, 4);
    expect((await submit(id, lead)).status).toBe(422);
    expect((await roundOf(id)).closedAt).toBeNull();
  });

  it("is for leads; members see the answers", async () => {
    const { lead, people } = await team(2);
    const id = await open(lead);
    const [first] = (await roundOf(id)).statements;
    await save(id, lead, first!.id, 4);
    expect((await save(id, people[1]!, first!.id, 1)).status).toBe(403);
    expect((await submit(id, people[1]!)).status).toBe(403);
    expect((await read(id, people[1]!)).body.answers).toEqual({ [first!.id]: 4 });
  });

  it("hides another organization's round", async () => {
    const id = await open((await team(3)).lead);
    const other = (await team(1)).lead;
    expect((await read(id, other)).status).toBe(404);
    expect((await save(id, other, crypto.randomUUID(), 1)).status).toBe(404);
    expect((await submit(id, other)).status).toBe(404);
    expect((await member("GET", "/api/v1/rounds", { cookie: other.cookie })).body.rounds).toEqual([]);
  });

  it("is read-only while the membership is paused", async () => {
    const { organization, lead } = await team(3);
    const id = await open(lead);
    await answerAll(id);
    await getDb().update(organizations).set({ paused: true }).where(eq(organizations.id, organization.id));
    expect((await submit(id, lead)).status).toBe(403);
    expect((await save(id, lead, crypto.randomUUID(), 1)).status).toBe(403);
    expect((await read(id, lead)).status).toBe(200);
    const home = await member("GET", "/api/v1/home", { cookie: lead.cookie });
    expect(home.body).toMatchObject({ tasks: [], openRound: { id } });
  });
});

describe("sending", () => {
  it("rolls back results and emails if the log fails, then closes once on retry", async () => {
    const { lead, people } = await team(2);
    const id = await open(lead);
    await answerAll(id, 4);
    const audit = vi.spyOn(log, "audit").mockRejectedValueOnce(new Error("Log unavailable"));
    try {
      expect((await submit(id, lead)).status).toBe(500);
    } finally {
      audit.mockRestore();
    }
    expect(await roundOf(id)).toMatchObject({ closedAt: null, results: null });
    expect(await emailsOf("results_ready")).toEqual([]);

    expect((await submit(id, lead)).status).toBe(200);
    expect((await roundOf(id)).results!.dimensions.people.score).toBe(4);
    expect(await emailsOf("results_ready")).toEqual([people[1]!.id]);
    expect(await getDb().$count(auditLog, eq(auditLog.action, "round.closed"))).toBe(1);
  });

  it("closes the round once when two leads send at the same time, and tells the others", async () => {
    const { organization, lead, people } = await team(3);
    const second = await person(organization.id, "lead");
    const id = await open(lead);
    await answerAll(id, 4);
    const sent = await Promise.all([submit(id, lead), submit(id, second)]);
    expect(sent.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(sent.find((result) => result.status === 409)!.body.error.code).toBe("round_closed");
    const sender = sent[0]!.status === 200 ? lead : second;
    const { results } = await roundOf(id);
    expect(results!.dimensions.people).toEqual({ score: 4, answers: 2, unsure: 0, notApplicable: 0 });
    const everyone = [...people, second].map((one) => one.id);
    expect((await emailsOf("results_ready")).sort()).toEqual(
      everyone.filter((one) => one !== sender.id).sort(),
    );
    const log = await getDb().select().from(auditLog).where(eq(auditLog.action, "round.closed"));
    expect(log).toMatchObject([{ category: "member", actorId: sender.id, subject: "#1" }]);
  });

  it("never loses or half-counts an answer that races it", async () => {
    const { organization, lead } = await team(1);
    const second = await person(organization.id, "lead");
    const id = await open(lead);
    await answerAll(id, 3);
    const changed = (await roundOf(id)).statements.find((one) => one.dimension === "people")!;
    const [sent, saved] = await Promise.all([submit(id, lead), save(id, second, changed.id, 1)]);
    expect(sent.status).toBe(200);
    expect([200, 409]).toContain(saved.status);
    const counted = saved.status === 200 ? 1 : 3;
    expect((await read(id, lead)).body.answers[changed.id]).toBe(counted);
    expect((await roundOf(id)).results!.dimensions.people.score).toBe((counted + 3) / 2);
  });

  it("is final, and the results stay when people leave", async () => {
    const { lead, people } = await team(2);
    const id = await finish(lead, 5);
    const [first] = (await roundOf(id)).statements;
    expect((await save(id, lead, first!.id, 1)).body.error.code).toBe("round_closed");
    expect((await submit(id, lead)).body.error.code).toBe("round_closed");
    await member("DELETE", `/api/v1/team/${people[1]!.id}`, { cookie: lead.cookie });
    const { body } = await member("GET", "/api/v1/rounds", { cookie: lead.cookie });
    expect(body).toMatchObject({ people: 1, rounds: [{ id, status: "closed", answered: 14 }] });
  });
});

describe("the jobs", () => {
  const change = (id: string, values: Partial<typeof rounds.$inferInsert>) =>
    getDb().update(rounds).set(values).where(eq(rounds.id, id));
  const closedOn = (id: string, day: string) => change(id, { closedAt: new Date(`${day}T10:00:00Z`) });
  const rounded = async (organizationId: string) =>
    (await getDb().select().from(rounds).where(eq(rounds.organizationId, organizationId))).length;

  it("open the next round of active organizations once, and never a first one", async () => {
    await putSettings(getDb(), { roundEveryMonths: 2, roundDays: 10 });
    await team(1);
    const finished = async (day: string) => {
      const { organization, lead } = await team(1);
      await closedOn(await finish(lead), day);
      return { organization, lead };
    };
    const old = addMonths(today(), -3);
    const due = await finished(old);
    const soon = await finished(addDays(today(), -5));
    const paused = await finished(old);
    await getDb()
      .update(organizations)
      .set({ paused: true })
      .where(eq(organizations.id, paused.organization.id));
    await Promise.all([openDueRounds(), openDueRounds()]);
    await openDueRounds();
    const second = await getDb().select().from(rounds).where(eq(rounds.number, 2));
    expect(second).toMatchObject([{ organizationId: due.organization.id, dueOn: addDays(today(), 10) }]);
    const { body } = await member("GET", "/api/v1/rounds", { cookie: soon.lead.cookie });
    expect(body.nextRoundOn).toBe(addMonths(addDays(today(), -5), 2));
  });

  it("use the current interval if it changes while the worker waits", async () => {
    const { organization, lead } = await team(1);
    await closedOn(await finish(lead), addMonths(today(), -4));
    let job!: Promise<void>;
    await getDb().transaction(async (tx) => {
      await tx.select().from(organizations).where(eq(organizations.id, organization.id)).for("update");
      job = openDueRounds();
      await waitForLockWaiter(tx);
      await putSettings(tx, { roundEveryMonths: 6, roundDays: 21 });
    });
    await job;
    expect(await rounded(organization.id)).toBe(1);
    expect(await emailsOf("round_opened")).toEqual([]);
    // A lead can still start early.
    expect((await roundOf(await open(lead))).number).toBe(2);
  });

  it("open once and email the right leads when a lead and the worker start together", async () => {
    const { organization, lead } = await team(1);
    await closedOn(await finish(lead), addMonths(today(), -4));
    const other = await person(organization.id, "lead");
    const [manual] = await Promise.all([
      member("POST", "/api/v1/rounds", { cookie: lead.cookie }),
      openDueRounds(),
    ]);
    expect([201, 409]).toContain(manual.status);
    const byLead = manual.status === 201;
    if (!byLead) expect(manual.body.error.code).toBe("round_open");
    expect(await rounded(organization.id)).toBe(2);
    const recipients = byLead ? [other.id] : [other.id, lead.id];
    expect((await emailsOf("round_opened")).sort()).toEqual(recipients.sort());
    const log = await getDb().select().from(auditLog).where(eq(auditLog.action, "round.opened"));
    expect(log.filter((entry) => entry.subject === "#2")).toMatchObject([
      { category: byLead ? "member" : "system", actorId: byLead ? lead.id : null },
    ]);
  });

  it("count from the end of a round, however long it was open", async () => {
    await putSettings(getDb(), { roundEveryMonths: 2, roundDays: 10 });
    const { organization, lead } = await team(1);
    const id = await finish(lead);
    await change(id, { openedAt: new Date(Date.now() - 200 * 86_400_000) });
    await openDueRounds();
    expect(await rounded(organization.id)).toBe(1);
  });

  it("remind the leads once, and leave a late round open", async () => {
    const { organization, lead } = await team(2);
    const second = await person(organization.id, "lead");
    await person(organization.id, "lead", { joinedAt: null });
    await person(organization.id, "lead", { emailReminders: false });
    const id = await open(lead);
    await remindRounds();
    expect(await emailsOf("round_reminder")).toEqual([]);
    await change(id, { dueOn: addDays(today(), 3) });
    await Promise.all([remindRounds(), remindRounds()]);
    await change(id, { dueOn: addDays(today(), -30) });
    await remindRounds();
    await openDueRounds();
    expect((await emailsOf("round_reminder")).sort()).toEqual([lead.id, second.id].sort());
    expect(await rounded(organization.id)).toBe(1);
    await answerAll(id);
    expect((await submit(id, lead)).body.round.status).toBe("closed");
  });

  it("go on when one organization fails", async () => {
    const [broken, fine] = [await team(1), await team(1)];
    for (const { lead } of [broken, fine]) await closedOn(await finish(lead), addMonths(today(), -12));
    // No number comes after the highest one: this organization's next round fails.
    await getDb()
      .update(rounds)
      .set({ number: 2_147_483_647 })
      .where(eq(rounds.organizationId, broken.organization.id));
    await openDueRounds();
    expect(await rounded(broken.organization.id)).toBe(1);
    expect(await rounded(fine.organization.id)).toBe(2);
  });
});
