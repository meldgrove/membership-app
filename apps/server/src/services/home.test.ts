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
  answered: 3,
  total: 14,
};
const scores = Object.fromEntries(DIMENSIONS.map((key, index) => [key, 1 + index / 2])) as never;
const results: Home["results"] = {
  rounds: [{ id: "one", number: 1, closedAt: "", scores }],
  peers: scores,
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
  ...changes,
});
const types = (changes: Parameters<typeof facts>[0]) =>
  tasksFor(facts(changes), day).map((task) => task.type);

it("guides a new lead", () => {
  expect(types({})).toEqual(["start_round", "add_passkey"]);
  const admin = { id: "me", adminRole: "admin" as const, passkeys: 0, role: "lead" as const };
  expect(types({ person: admin })).toEqual(["add_passkey", "start_round"]);
});

it("asks leads to answer, and nobody else", () => {
  const person = { id: "me", adminRole: null, passkeys: 1, role: "lead" as const };
  expect(tasksFor(facts({ person, openRound: round }), day)).toMatchObject([
    { type: "answer", overdue: true, dueOn: round.dueOn, progress: { done: 3, of: 14 } },
  ]);
  expect(types({ person: { ...person, role: "member" }, openRound: round })).toEqual([]);
});

it("shows my own check-ins of the next two days", () => {
  const runs = [run("a", "me", "2026-06-12"), run("b", "me", "2026-06-13"), run("c", "other", "2026-06-01")];
  const person = { id: "me", adminRole: null, passkeys: 0, role: "member" as const };
  const tasks = tasksFor(facts({ person, results, runs }), day);
  expect(tasks.map((task) => task.href)).toEqual(["/experiments/runs/a"]);
});

it("asks for a focus and an experiment once there are results, and nothing when read-only", () => {
  expect(types({ results })).toEqual(["choose_focus", "start_experiment", "add_passkey"]);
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
