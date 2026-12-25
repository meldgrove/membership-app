import { DIMENSIONS, type Dimension } from "./dimensions";

/** An experiment's outcomes in other organizations show only once this many finished it. */
export const MIN_OUTCOMES = 3;
/** Fewer other organizations than this: no comparison. */
export const MIN_PEERS = 5;
export const MAX_FOCUS = 2;
export const ANSWER_VALUES = [1, 2, 3, 4, 5] as const;
export type AnswerValue = (typeof ANSWER_VALUES)[number];

/** 1 to 5, null for "don't know", or that the statement does not apply, e.g. one about a team to a single person. */
export type Answer = number | null | "not_applicable";
export type ScoredAnswer = { dimension: Dimension; value: Answer };

export type DimensionResult = {
  /** Average of the answers from 1 to 5, not rounded; null without any. Never zero. */
  score: number | null;
  answers: number;
  unsure: number;
  notApplicable: number;
};
export type RoundResults = { dimensions: Record<Dimension, DimensionResult> };

export function average(values: readonly number[]): number | null {
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** The results of a round. "Don't know" and "doesn't apply" are counted, but not part of a score. */
export function computeResults(answers: readonly ScoredAnswer[]): RoundResults {
  return {
    dimensions: Object.fromEntries(
      DIMENSIONS.map((dimension) => {
        const own = answers.filter((answer) => answer.dimension === dimension).map(({ value }) => value);
        const values = own.filter((value) => typeof value === "number");
        return [
          dimension,
          {
            score: average(values),
            answers: values.length,
            unsure: own.filter((value) => value === null).length,
            notApplicable: own.filter((value) => value === "not_applicable").length,
          },
        ];
      }),
    ) as RoundResults["dimensions"],
  };
}

export type DimensionScores = Record<Dimension, number | null>;

export const scoresOf = (results: Pick<RoundResults, "dimensions">): DimensionScores =>
  Object.fromEntries(DIMENSIONS.map((key) => [key, results.dimensions[key].score])) as DimensionScores;

/**
 * The average of other organizations per dimension. Every organization counts
 * once, whatever its size. Null for a dimension fewer than MIN_PEERS
 * organizations have a score for.
 */
export function peerAverage(organizations: readonly DimensionScores[]): DimensionScores {
  return Object.fromEntries(
    DIMENSIONS.map((key) => {
      const values = organizations.flatMap((scores) => (scores[key] === null ? [] : [scores[key]]));
      return [key, values.length < MIN_PEERS ? null : average(values)];
    }),
  ) as DimensionScores;
}

export function roundScore(value: number): number {
  return Math.round(value * 10) / 10;
}

/** The lowest-scored dimensions first; dimensions without a score are left out. */
export function weakestDimensions(scores: DimensionScores): Dimension[] {
  return DIMENSIONS.filter((key) => scores[key] !== null).sort((a, b) => scores[a]! - scores[b]!);
}
