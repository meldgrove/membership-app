import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DIMENSIONS, type Dimension } from "@membership/shared/dimensions";
import { computeResults, type Answer } from "@membership/shared/scoring";
import type { Statement } from "@membership/shared/api/member";
import { DEFAULT_EXPERIMENTS } from "../../content/experiments";
import { addDays, today } from "../../core/dates";
import { getDb } from "../../db/client";
import { answers, auditLog, experiments, organizations, rounds, runs } from "../../db/schema";
import { reportData } from "../../services/report-data";
import {
  admin,
  adminCookie,
  createOrganization,
  createStatements,
  createUser,
  member,
  memberCookie,
  resetDatabase,
} from "../../test/helpers";

let statements: Statement[];
beforeEach(async () => {
  await resetDatabase();
  statements = (await createStatements()).map(({ id, dimension, text }) => ({ id, dimension, text }));
});

async function lead(values: Parameters<typeof createOrganization>[0] = {}) {
  const organization = await createOrganization(values);
  const user = await createUser({ organizationId: organization.id, role: "lead" });
  return { organization, user, cookie: await memberCookie(user.id) };
}

/** A closed round with one answer for every statement, or the answers in turn. */
async function closedRound(organizationId: string, number: number, ...given: Answer[]) {
  const answered = statements.map((one, index) => ({ ...one, value: given[index % given.length]! }));
  const [round] = await getDb()
    .insert(rounds)
    .values({
      organizationId,
      number,
      statements,
      dueOn: today(),
      closedAt: new Date(),
      results: computeResults(answered),
    })
    .returning();
  await getDb()
    .insert(answers)
    .values(
      answered.map(({ id, value }) => ({
        roundId: round!.id,
        statementId: id,
        value: value === "not_applicable" ? null : value,
        applies: value !== "not_applicable",
      })),
    );
  return round!;
}
const all = (value: number | null) => Object.fromEntries(DIMENSIONS.map((dimension) => [dimension, value]));
const firstRound = async () => (await getDb().select().from(rounds).where(eq(rounds.number, 1)))[0]!;
const get = (cookie: string, path: string) => member("GET", `/api/v1${path}`, { cookie });

describe("results", () => {
  it("show nothing of an open round", async () => {
    const { organization, cookie } = await lead();
    const [round] = await getDb()
      .insert(rounds)
      .values({ organizationId: organization.id, number: 1, statements, dueOn: today() })
      .returning();
    await getDb()
      .insert(answers)
      .values(statements.map(({ id }) => ({ roundId: round!.id, statementId: id, value: 5 })));
    expect((await get(cookie, "/results")).body).toEqual({ rounds: [], peers: all(null), focus: [] });
    expect((await get(cookie, `/results/dimensions/people?round=${round!.id}`)).status).toBe(404);
    expect((await get(cookie, "/results/report.pdf")).status).toBe(404);
  });

  it("show scores and answers to everyone in the organization", async () => {
    const { organization, cookie } = await lead();
    const colleague = await memberCookie((await createUser({ organizationId: organization.id })).id);
    await closedRound(organization.id, 1, 3);
    // Every area has two statements: one gets a 2, the other does not apply.
    const round = await closedRound(organization.id, 2, 2, "not_applicable");
    for (const who of [cookie, colleague]) {
      const { body } = await get(who, "/results");
      expect(body.rounds).toMatchObject([
        { number: 1, scores: all(3) },
        { number: 2, scores: all(2) },
      ]);
      const detail = (await get(who, "/results/dimensions/people")).body;
      expect(detail).toMatchObject({
        round: { id: round.id },
        result: { score: 2, answers: 1, unsure: 0, notApplicable: 1 },
        peers: null,
        history: [{ score: 3 }, { score: 2 }],
      });
      expect(detail.statements).toMatchObject([
        { answer: 2, previous: 3 },
        { answer: "not_applicable", previous: 3 },
      ]);
    }
    const first = (await get(cookie, `/results/dimensions/people?round=${(await firstRound()).id}`)).body;
    expect(first.statements[0]).not.toHaveProperty("previous");
  });

  it("compare with five other active organizations, never with fewer", async () => {
    const { organization, cookie } = await lead();
    await closedRound(organization.id, 1, 1);
    const others = [];
    for (let index = 0; index < 5; index++) {
      const peer = await createOrganization();
      await closedRound(peer.id, 1, 1);
      await closedRound(peer.id, 2, index + 1);
      others.push(peer);
    }
    expect((await get(cookie, "/results")).body.peers).toEqual(all(3));
    const paused = { paused: true };
    await getDb().update(organizations).set(paused).where(eq(organizations.id, others[0]!.id));
    expect((await get(cookie, "/results")).body.peers).toEqual(all(null));
  });

  it("require five scores per dimension for analytics and five other scores for members", async () => {
    const { organization, cookie } = await lead();
    await closedRound(organization.id, 1, 1);
    for (let index = 0; index < 4; index++) await closedRound((await createOrganization()).id, 1, 3);
    const fifth = await createOrganization({ membershipEnd: today() });
    await closedRound(fifth.id, 1, 5);
    await closedRound(fifth.id, 2, ...statements.map(({ dimension }) => (dimension === "people" ? null : 3)));
    const ended = await createOrganization({ membershipEnd: addDays(today(), -1) });
    await closedRound(ended.id, 1, 5);

    // Five organizations scored people, but only four are peers.
    const adminSession = await adminCookie((await createUser({ adminRole: "admin" })).id);
    const analytics = await admin("GET", "/api/v1/analytics", { cookie: adminSession });
    expect(analytics.body.scores.people).toBeCloseTo(2.6);
    const peers = { ...all(3), people: null };
    expect((await get(cookie, "/results")).body.peers).toEqual(peers);
    expect((await get(cookie, "/home")).body.results.peers).toEqual(peers);
    expect((await get(cookie, "/results/dimensions/people")).body.peers).toBeNull();
    expect((await reportData(getDb(), organization))?.peers).toEqual(peers);

    await closedRound(fifth.id, 3, 3);
    expect((await get(cookie, "/results")).body.peers).toEqual(all(3));
    expect((await reportData(getDb(), organization))?.peers).toEqual(all(3));
  });

  it("stay inside the organization", async () => {
    const mine = await lead();
    const theirs = await lead();
    const round = await closedRound(theirs.organization.id, 1, 2);
    await closedRound(mine.organization.id, 1, 4);
    expect((await get(mine.cookie, `/results/dimensions/people?round=${round.id}`)).status).toBe(404);
    expect((await get(mine.cookie, "/results/dimensions/unknown")).status).toBe(404);
    expect((await get(mine.cookie, "/results")).body.rounds).toHaveLength(1);
    expect((await get(mine.cookie, "/results/export.csv")).body.toString()).not.toContain("2,00");
  });
});

it("lets only leads of active memberships choose the focus", async () => {
  const { organization, cookie } = await lead({ membershipEnd: today() });
  const put = (who: string, dimensions: string[]) =>
    member("PUT", "/api/v1/results/focus", { cookie: who, body: { dimensions } });
  expect((await put(cookie, ["people", "assets"])).body.focus).toEqual(["people", "assets"]);
  for (const wrong of [["people", "people"], ["people", "assets", "direction"], ["other"]])
    expect((await put(cookie, wrong)).status).toBe(422);
  const colleague = await createUser({ organizationId: organization.id });
  expect((await put(await memberCookie(colleague.id), [])).status).toBe(403);
  for (const change of [{ paused: true }, { paused: false, membershipEnd: addDays(today(), -1) }]) {
    await getDb().update(organizations).set(change).where(eq(organizations.id, organization.id));
    const denied = await put(cookie, []);
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("membership_inactive");
    expect((await get(cookie, "/results")).body.focus).toEqual(["people", "assets"]);
  }
  expect(await getDb().select().from(auditLog)).toMatchObject([
    { action: "focus.changed", subject: "people, assets" },
  ]);
});

describe("downloads", () => {
  it("export scores for a spreadsheet in both languages", async () => {
    const { organization, cookie } = await lead({ name: "=Größe; e. V." });
    await closedRound(organization.id, 1, 2, 3);
    const de = await get(cookie, "/results/export.csv?locale=de");
    expect(de.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(de.headers.get("content-disposition")).toBe(
      'attachment; filename="Groesse-e-V-KI-Ergebnisse.csv"',
    );
    const lines = de.body.toString().split("\r\n");
    expect(lines[0].startsWith("\uFEFFOrganisation;Runde;")).toBe(true);
    expect(lines).toHaveLength(1 + 7 + 1);
    expect(lines[1]).toBe(`"'=Größe; e. V.";1;${today()};Ausrichtung;2,50;2;0;0`);
    const en = await get(cookie, "/results/export.csv?locale=en");
    expect(en.body.toString()).toContain(";Direction;2.50;2;0;0");
    expect((await get(cookie, "/results/export.csv?locale=fr")).status).toBe(422);
  });

  it("make the report as a PDF", async () => {
    const { organization, cookie } = await lead({ name: "東京 🚀" });
    await closedRound(organization.id, 1, 2, 3);
    const { status, headers, body } = await get(cookie, "/results/report.pdf?locale=en");
    expect([status, headers.get("content-type")]).toEqual([200, "application/pdf"]);
    expect(headers.get("content-disposition")).toBe('attachment; filename="AI-report-round-1.pdf"');
    expect(body.subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("experiments", () => {
  const addExperiments = () => getDb().insert(experiments).values(DEFAULT_EXPERIMENTS).returning();
  const finished = (
    organizationId: string,
    experimentId: string,
    outcome: "worked" | "not",
    finishedAt = new Date(),
  ) =>
    getDb().insert(runs).values({
      organizationId,
      experimentId,
      steps: [],
      status: "done",
      outcome,
      startedOn: today(),
      checkInEveryDays: 7,
      learning: "Between us",
      finishedAt,
    });

  it("count each organization's newest outcome once, from three on", async () => {
    const { organization, cookie } = await lead();
    const [experiment] = await addExperiments();
    const id = experiment!.id;
    const [one, two] = [await createOrganization(), await createOrganization()];
    await finished(organization.id, id, "worked");
    await finished(one.id, id, "worked", new Date(Date.now() - 86_400_000));
    await finished(one.id, id, "not");
    expect((await get(cookie, `/experiments/${id}`)).body.outcomes).toBeNull();
    await finished(two.id, id, "worked");
    const { body } = await get(cookie, `/experiments/${id}`);
    expect(body).toMatchObject({
      outcomes: { worked: 2, partly: 0, not: 1 },
      run: { status: "done", outcome: "worked" },
    });
    expect(JSON.stringify(body)).not.toContain("Between us");
  });

  it("hide unpublished ones, except from those who tried them", async () => {
    const [mine, theirs] = [await lead(), await lead()];
    const [draft] = await addExperiments();
    await getDb().update(experiments).set({ published: false }).where(eq(experiments.id, draft!.id));
    await finished(mine.organization.id, draft!.id, "worked");
    const { body } = await get(mine.cookie, "/experiments");
    expect(body.experiments).toHaveLength(DEFAULT_EXPERIMENTS.length - 1);
    expect((await get(mine.cookie, `/experiments/${draft!.id}`)).status).toBe(200);
    expect((await get(theirs.cookie, `/experiments/${draft!.id}`)).status).toBe(404);
  });

  it("suggest what fits the focus and the results", async () => {
    const { organization, cookie } = await lead();
    const list = await addExperiments();
    const dimensionsOf = async (): Promise<Dimension[]> =>
      (await get(cookie, "/experiments")).body.suggested.map(
        (id: string) => list.find((one) => one.id === id)!.dimension,
      );
    expect(await dimensionsOf()).toEqual(["direction", "execution", "governance"]);
    await closedRound(organization.id, 1, 2);
    const focus: Dimension[] = ["resilience"];
    await getDb().update(organizations).set({ focus }).where(eq(organizations.id, organization.id));
    expect(await dimensionsOf()).toEqual(["resilience", "resilience", "direction"]);
    const { suggestions } = (await get(cookie, "/results/dimensions/resilience")).body;
    expect(suggestions).toHaveLength(2);
    expect(suggestions[0]).not.toHaveProperty("published");
  });
});

it("needs a sign-in and an organization everywhere", async () => {
  const id = crypto.randomUUID();
  const admin = await memberCookie((await createUser({ adminRole: "admin" })).id);
  for (const path of [
    "/home",
    "/rounds",
    `/rounds/${id}/questionnaire`,
    "/results",
    "/results/report.pdf",
    "/results/export.csv",
    "/results/dimensions/people",
    "/experiments",
    `/experiments/${id}`,
    "/runs",
    `/runs/${id}`,
    "/team",
    "/support",
    `/support/${id}`,
  ]) {
    expect([path, (await member("GET", `/api/v1${path}`)).status]).toEqual([path, 401]);
    expect([path, (await get(admin, path)).body.error.code]).toEqual([path, "no_organization"]);
  }
});

it("puts the start page together", async () => {
  const { organization, cookie } = await lead();
  await closedRound(organization.id, 1, 2);
  const { body } = await get(cookie, "/home");
  expect(body).toMatchObject({ openRound: null, runs: [], results: { rounds: [{ number: 1 }] } });
  expect(body.nextRoundOn > addDays(today(), 80)).toBe(true);
  expect(body.tasks.map((task: { type: string }) => task.type)).toEqual([
    "choose_focus",
    "start_experiment",
    "add_passkey",
  ]);
});
