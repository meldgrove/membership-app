import { describe, expect, it } from "vitest";
import { DIMENSIONS } from "./dimensions";
import {
  computeResults,
  ownScores,
  peerAverage,
  scoresOf,
  weakestDimensions,
  type DimensionScores,
} from "./scoring";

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
    const results = computeResults(
      [2, 5, 5, null].map((value) => answer("a", value)),
      4,
    );
    expect(results.dimensions.direction).toEqual({ score: 4, answers: 3, unsure: 1 });
    expect(results.statements!.a).toMatchObject({ average: 4, distribution: [0, 1, 0, 0, 2], unsure: 1 });
    expect(results.statements!.a!.spread).toBeCloseTo(Math.SQRT2);
  });

  it("has no score, not zero, without answers", () => {
    const results = computeResults([answer("a", null)], 3);
    expect(results.dimensions.direction.score).toBeNull();
    expect(results.dimensions.people).toEqual({ score: null, answers: 0, unsure: 0 });
  });

  it("hides a statement that fewer than three people rated, in its dimension too", () => {
    const rare = [5, 5, null].map((value) => answer("rare", value));
    const hidden = { average: null, distribution: [0, 0, 0, 0, 0], unsure: 1, spread: null };
    expect(computeResults(rare, 3)).toMatchObject({
      dimensions: { direction: { score: null, answers: 0, unsure: 1 } },
      statements: { rare: hidden },
    });
    const both = computeResults([...rare, ...[1, 1, 1].map((value) => answer("a", value))], 3);
    expect(both.dimensions.direction).toEqual({ score: 1, answers: 3, unsure: 1 });
  });

  it("gives nothing away below three respondents, but people see their own scores", () => {
    const answers = [answer("a", 1), answer("a", 5)];
    const { dimensions, statements } = computeResults(answers, 2);
    expect(statements).toBeNull();
    expect(dimensions.direction).toEqual({ score: null, answers: 0, unsure: 0 });
    expect(ownScores(answers).direction).toBe(3);
  });
});

describe("peerAverage", () => {
  it("needs five organizations with a score", () => {
    expect(peerAverage([1, 2, 3, 4, null].map(scores)).direction).toBeNull();
    expect(peerAverage([1, 2, 3, 4, 5].map(scores)).direction).toBe(3);
  });
});

it("lists the weakest dimensions first and skips missing scores", () => {
  const answers = [1, 2, 3].flatMap(() => [
    answer("a", 4),
    { statementId: "b", dimension: "people" as const, value: 2 },
  ]);
  const results = computeResults(answers, 3);
  expect(weakestDimensions(scoresOf(results))).toEqual(["people", "direction"]);
});
