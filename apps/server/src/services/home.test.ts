import { expect, it } from "vitest";
import type { Home, RoundSummary, Run } from "@membership/shared/api/member";
import { DIMENSIONS } from "@membership/shared/dimensions";
import { suggest } from "./experiments";
import { tasksFor } from "./home";

const day = "2026-06-10";
const round: RoundSummary = {
  id: "round",
  number: 2,
  status: "open",
  openedAt: "2026-06-01T08:00:00Z",
  dueOn: "2026-06-09",
  closedAt: null,
  respondents: 2,
  invited: 5,
  mine: "submitted",
};
const scores = Object.fromEntries(DIMENSIONS.map((key, index) => [key, 1 + index / 2])) as never;
const results: Home["results"] = {
  rounds: [{ id: "one", number: 1, closedAt: "", respondents: 3, invited: 3, scores }],
  peers: scores,
  mine: null,
  focus: [],
};
const run = (id: string, ownerId: string, nextCheckInOn: string): Run => ({
  id,
  experiment: { id: "e", dimension: "people", title: { de: "Titel", en: "Title" } },
  status: "running",
  owner: { id: ownerId, name: "" },
  startedOn: "2026-05-01",
  checkInEveryDays: 7,
  nextCheckInOn,
  lastCheckIn: null,
  finishedAt: null,
  outcome: null,
});
const facts = (changes: Partial<Parameters<typeof tasksFor>[0]> = {}): Parameters<typeof tasksFor>[0] => ({
  person: { id: "me", adminRole: null, passkeys: 0, role: "lead" },
  state: "active",
  openRound: null,
  nextRoundOn: null,
  results: { ...results, rounds: [] },
  runs: [],
  people: 1,
  progress: null,
  ...changes,
});
const types = (changes: Parameters<typeof facts>[0]) =>
  tasksFor(facts(changes), day).map((task) => task.type);

it("guides a new lead", () => {
  expect(types({ people: 2 })).toEqual(["invite_colleagues", "add_passkey"]);
  expect(types({ people: 3 })).toEqual(["start_round", "add_passkey"]);
  const admin = { id: "me", adminRole: "admin" as const, passkeys: 0, role: "lead" as const };
  expect(types({ person: admin })).toEqual(["add_passkey", "invite_colleagues"]);
});

it("asks a lead to remind others only after their own answers", () => {
  const person = { id: "me", adminRole: null, passkeys: 1, role: "lead" as const };
  const [task] = tasksFor(facts({ person, people: 5, openRound: round }), day);
  expect(task).toMatchObject({ type: "remind_colleagues", overdue: true, progress: { done: 2, of: 5 } });
  const progress = { done: 3, of: 14 };
  const draft = tasksFor(facts({ person, people: 5, openRound: { ...round, mine: "draft" }, progress }), day);
  expect(draft).toMatchObject([{ type: "answer", progress, dueOn: round.dueOn }]);
});

it("shows my own check-ins of the next two days", () => {
  const runs = [run("a", "me", "2026-06-12"), run("b", "me", "2026-06-13"), run("c", "other", "2026-06-01")];
  const person = { id: "me", adminRole: null, passkeys: 0, role: "member" as const };
  const tasks = tasksFor(facts({ person, people: 5, results, runs }), day);
  expect(tasks.map((task) => task.href)).toEqual(["/experiments/runs/a"]);
});

it("asks for a focus and an experiment once there are results, and nothing when read-only", () => {
  expect(types({ people: 5, results })).toEqual(["choose_focus", "start_experiment", "add_passkey"]);
  expect(types({ state: "paused" })).toEqual([]);
});

it("suggests focus, then weakest dimensions, and only what is new", () => {
  const cards = DIMENSIONS.flatMap((dimension) =>
    [1, 2].map((number) => ({ id: `${dimension} ${number}`, dimension, run: null as never })),
  );
  expect(suggest(cards, ["assets"], scores)).toEqual(["assets 1", "assets 2", "direction 1"]);
  expect(suggest(cards, [], null)).toEqual(["direction 1", "execution 1", "governance 1"]);
  const tried = cards.map((card) => ({
    ...card,
    run: card.dimension === "assets" ? { id: "r", status: "done" as const, outcome: null } : null,
  }));
  expect(suggest(tried, ["assets"], scores)[0]).toBe("direction 1");
});
