import { describe, expect, it } from "vitest";
import { DIMENSIONS } from "./dimensions";
import {
  computeResults,
  peerAverage,
  scoresOf,
  weakestDimensions,
  type Answer,
  type DimensionScores,
} from "./scoring";

const answer = (value: Answer) => ({ dimension: "direction" as const, value });
const scores = (direction: number | null): DimensionScores =>
  Object.fromEntries(
    DIMENSIONS.map((key) => [key, key === "direction" ? direction : null]),
  ) as DimensionScores;

describe("computeResults", () => {
  it("averages answers and leaves out don't know and doesn't apply", () => {
    const { dimensions } = computeResults(([2, 5, 5, null, "not_applicable"] as const).map(answer));
    expect(dimensions.direction).toEqual({ score: 4, answers: 3, unsure: 1, notApplicable: 1 });
  });

  it("has a score from a single answer on", () => {
    expect(computeResults([answer(2)]).dimensions.direction.score).toBe(2);
  });

  it("has no score, not zero, without answers from 1 to 5", () => {
    const { dimensions } = computeResults([answer(null), answer("not_applicable")]);
    expect(dimensions.direction.score).toBeNull();
    expect(dimensions.people).toEqual({ score: null, answers: 0, unsure: 0, notApplicable: 0 });
  });
});

describe("peerAverage", () => {
  it("needs five organizations with a score", () => {
    expect(peerAverage([1, 2, 3, 4, null].map(scores)).direction).toBeNull();
    expect(peerAverage([1, 2, 3, 4, 5].map(scores)).direction).toBe(3);
  });
});

it("lists the weakest dimensions first and skips missing scores", () => {
  const results = computeResults([answer(4), { dimension: "people", value: 2 }]);
  expect(weakestDimensions(scoresOf(results))).toEqual(["people", "direction"]);
});
