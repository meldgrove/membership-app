import { describe, expect, it } from "vitest";
import { DIMENSIONS } from "./dimensions";
import { computeResults, peerAverage, scoresOf, weakestDimensions, type DimensionScores } from "./scoring";

const answer = (statementId: string, value: number | null) => ({
  statementId,
  dimension: "direction" as const,
  value,
});
const scores = (direction: number | null): DimensionScores =>
  Object.fromEntries(
    DIMENSIONS.map((key) => [key, key === "direction" ? direction : null]),
  ) as DimensionScores;

describe("computeResults", () => {
  it("averages answers and leaves out don't know", () => {
    const results = computeResults([answer("a", 2), answer("a", 5), answer("a", null)], 3);
    expect(results.dimensions.direction).toEqual({ score: 3.5, answers: 2, unsure: 1 });
    expect(results.statements!.a).toEqual({
      average: 3.5,
      distribution: [0, 1, 0, 0, 1],
      unsure: 1,
      spread: 1.5,
    });
  });

  it("has no score, not zero, without answers", () => {
    const results = computeResults([answer("a", null)], 3);
    expect(results.dimensions.direction.score).toBeNull();
    expect(results.dimensions.people).toEqual({ score: null, answers: 0, unsure: 0 });
  });

  it("hides results per statement below three respondents", () => {
    expect(computeResults([answer("a", 1), answer("a", 5)], 2).statements).toBeNull();
  });
});

describe("peerAverage", () => {
  it("needs five organizations with a score", () => {
    expect(peerAverage([1, 2, 3, 4, null].map(scores)).direction).toBeNull();
    expect(peerAverage([1, 2, 3, 4, 5].map(scores)).direction).toBe(3);
  });
});

it("lists the weakest dimensions first and skips missing scores", () => {
  const results = computeResults([answer("a", 4), { statementId: "b", dimension: "people", value: 2 }], 3);
  expect(weakestDimensions(scoresOf(results))).toEqual(["people", "direction"]);
});
