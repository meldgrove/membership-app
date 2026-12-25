import { expect, it } from "vitest";
import type { Dimension } from "@membership/shared/dimensions";
import type { Statement } from "@membership/shared/api/member";
import { missingIn, neighbors, resumeAt, stepsOf } from "./steps";

const statement = (id: string, dimension: Dimension): Statement => ({
  id,
  dimension,
  text: { de: id, en: id },
});
const steps = stepsOf([
  statement("p1", "people"),
  statement("d1", "direction"),
  statement("p2", "people"),
  statement("d2", "direction"),
]);

it("makes one step per dimension with statements, in the fixed order", () => {
  expect(steps.map((step) => [step.dimension, step.statements.map(({ id }) => id)])).toEqual([
    ["direction", ["d1", "d2"]],
    ["people", ["p1", "p2"]],
  ]);
});

it("counts “don't know” as an answer", () => {
  expect(missingIn(steps[0]!, { d1: null }).map(({ id }) => id)).toEqual(["d2"]);
});

it("goes on where something is missing", () => {
  expect(resumeAt(steps, {})).toBe("intro");
  expect(resumeAt(steps, { p1: 1 })).toBe("direction");
  expect(resumeAt(steps, { d1: 1, d2: null, p1: 1 })).toBe("people");
  expect(resumeAt(steps, { d1: 1, d2: null, p1: 1, p2: 3 })).toBe("review");
});

it("knows the places around each one", () => {
  expect(neighbors(steps, "intro")).toEqual({ previous: undefined, next: "direction" });
  expect(neighbors(steps, "direction")).toEqual({ previous: "intro", next: "people" });
  expect(neighbors(steps, "people")).toEqual({ previous: "direction", next: "review" });
  expect(neighbors(steps, "review")).toEqual({ previous: "people", next: undefined });
});
