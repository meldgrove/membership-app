import { beforeEach, describe, expect, it } from "vitest";
import { addDays, today } from "../../core/dates";
import { getDb } from "../../db/client";
import { activityDays, passkeys } from "../../db/schema";
import { lastMonths } from "../../services/analytics";
import { admin, createOrganization, createUser, resetDatabase } from "../../test/helpers";
import { closedRound, createRun, openRound, signIn } from "./test-data";

let cookie: string;
beforeEach(async () => {
  await resetDatabase();
  ({ cookie } = await signIn("admin"));
});
const get = async (path: string) => (await admin("GET", `/api/v1${path}`, { cookie })).body;
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

it("ends each month on its last day and this month today", () => {
  expect(lastMonths(3, "2027-01-15")).toEqual([
    { month: "2026-11", first: "2026-11-01", last: "2026-11-30" },
    { month: "2026-12", first: "2026-12-01", last: "2026-12-31" },
    { month: "2027-01", first: "2027-01-01", last: "2027-01-15" },
  ]);
});

describe("an empty installation", () => {
  it("shows nothing as unknown, never as zero", async () => {
    const analytics = await get("/analytics");
    expect(analytics.months).toHaveLength(6);
    expect(analytics.weeks).toHaveLength(26);
    expect(analytics.months[0].participation).toBeNull();
    expect(Object.values(analytics.scores)).toEqual(Array(7).fill(null));
    expect(analytics.engagement).toEqual([]);
    const dashboard = await get("/dashboard");
    expect(dashboard.members).toEqual({ value: 0, previous: null });
    expect(dashboard.growth).toHaveLength(12);
  });
});

it("counts members, activity, rounds and experiments", async () => {
  const old = await createOrganization({
    name: "Old",
    membershipStart: addDays(today(), -400),
    createdAt: daysAgo(400),
  });
  await createOrganization({
    name: "Over",
    membershipStart: addDays(today(), -20),
    membershipEnd: addDays(today(), -1),
  });
  const early = await createUser({ organizationId: old.id, joinedAt: daysAgo(395) });
  const late = await createUser({ organizationId: old.id, joinedAt: daysAgo(1) });
  await createUser({ organizationId: old.id, joinedAt: null });
  await getDb()
    .insert(activityDays)
    .values([
      { userId: early.id, day: addDays(today(), -30) },
      { userId: early.id, day: addDays(today(), -31) },
      { userId: late.id, day: today() },
    ]);
  await getDb().insert(passkeys).values({
    userId: early.id,
    credentialID: "one",
    publicKey: "key",
    counter: 0,
    deviceType: "singleDevice",
    backedUp: false,
  });
  await closedRound(old.id, 3, { number: 1, invited: 4 });
  await openRound(old.id, [early.id], 3, 2);
  await createRun(old.id, { startedOn: today() });
  await createRun(old.id, {
    startedOn: addDays(today(), -100),
    status: "done",
    outcome: "worked",
    finishedAt: new Date(),
    nextCheckInOn: null,
  });

  const dashboard = await get("/dashboard");
  expect(dashboard).toMatchObject({
    organizations: { value: 1, previous: 1 },
    members: { value: 2, previous: 1 },
    activeMembers: { value: 1, previous: 1 },
    runningExperiments: { value: 1, previous: 1 },
    openRounds: [{ organization: { id: old.id }, number: 2, respondents: 1, invited: 3 }],
  });
  expect(dashboard.growth[0]).toMatchObject({ members: 1, organizations: 1 });
  expect(dashboard.growth[11]).toMatchObject({ members: 2, organizations: 1 });

  const analytics = await get("/analytics?months=3");
  expect(analytics.weeks).toHaveLength(13);
  expect(analytics.weeks[12].active).toBeGreaterThanOrEqual(1);
  expect(analytics.months[2]).toMatchObject({
    month: today().slice(0, 7),
    members: 2,
    experimentsStarted: 1,
    experimentsFinished: 1,
    participation: 0.75,
  });
  expect(analytics).toMatchObject({
    funnel: { organizations: 2, withFirstRound: 1, withResults: 1, withExperiment: 1, withSecondRound: 1 },
    outcomes: { worked: 1, partly: 0, not: 0, stopped: 0 },
    passkeys: { members: 2, with: 1 },
    engagement: [{ id: old.id, name: "Old", members: 2, active: 1 }],
  });
  expect((await admin("GET", "/api/v1/analytics?months=5", { cookie })).status).toBe(422);
});

it("averages scores only with five organizations that enough people answered for", async () => {
  for (let count = 0; count < 4; count++) {
    const organization = await createOrganization();
    await closedRound(organization.id, 3, { number: 1, value: 1 });
    await closedRound(organization.id, 3, { number: 2, value: 4 });
  }
  const few = await createOrganization();
  await closedRound(few.id, 2, { value: 5 });
  const paused = await createOrganization({ paused: true });
  await closedRound(paused.id, 3, { value: 5 });
  expect((await get("/analytics")).scores.people).toBeNull();
  const fifth = await createOrganization();
  await closedRound(fifth.id, 3, { value: 3 });
  expect((await get("/analytics")).scores.people).toBeCloseTo(3.8);
});
