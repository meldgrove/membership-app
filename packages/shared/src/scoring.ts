import { DIMENSIONS, type Dimension } from "./dimensions";

/** A round needs this many people to open and this many respondents to close, so that no average gives one person away. */
export const MIN_RESPONDENTS = 3;
/** Fewer other organizations than this: no comparison. */
export const MIN_PEERS = 5;
export const MAX_FOCUS = 2;
/** Colleagues disagree when their answers to one statement are at least this far apart (on a scale of 1 to 5). */
export const DISAGREEMENT_SPREAD = 1;

export const ANSWER_VALUES = [1, 2, 3, 4, 5] as const;
export type AnswerValue = (typeof ANSWER_VALUES)[number];

/** One answer; null means "don't know". */
export type ScoredAnswer = { statementId: string; dimension: Dimension; value: number | null };

export type DimensionResult = {
  /** Average of all answers from 1 to 5, not rounded; null without any answer. Never zero. */
  score: number | null;
  answers: number;
  unsure: number;
};
export type StatementResult = {
  average: number | null;
  /** How many people chose 1, 2, 3, 4 and 5. */
  distribution: [number, number, number, number, number];
  unsure: number;
  /** Standard deviation of the answers; null with fewer than two. */
  spread: number | null;
};
export type RoundResults = {
  respondents: number;
  dimensions: Record<Dimension, DimensionResult>;
  /** By statement id. Null below MIN_RESPONDENTS respondents. */
  statements: Record<string, StatementResult> | null;
};

export function average(values: readonly number[]): number | null {
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function spread(values: readonly number[]): number | null {
  if (values.length < 2) return null;
  const mean = average(values)!;
  return Math.sqrt(average(values.map((value) => (value - mean) ** 2))!);
}

function dimensionResults(answers: readonly ScoredAnswer[]): RoundResults["dimensions"] {
  return Object.fromEntries(
    DIMENSIONS.map((dimension) => {
      const own = answers.filter((answer) => answer.dimension === dimension);
      const values = own.flatMap((answer) => (answer.value === null ? [] : [answer.value]));
      return [
        dimension,
        { score: average(values), answers: values.length, unsure: own.length - values.length },
      ];
    }),
  ) as Record<Dimension, DimensionResult>;
}

/**
 * The results of a round, from the answers of everyone who submitted. Below
 * MIN_RESPONDENTS they are empty, even if such a round should ever be closed.
 */
export function computeResults(answers: readonly ScoredAnswer[], respondents: number): RoundResults {
  if (respondents < MIN_RESPONDENTS)
    return { respondents, dimensions: dimensionResults([]), statements: null };
  const dimensions = dimensionResults(answers);

  const statements: Record<string, StatementResult> = {};
  for (const id of new Set(answers.map((answer) => answer.statementId))) {
    const own = answers.filter((answer) => answer.statementId === id);
    const values = own.flatMap((answer) => (answer.value === null ? [] : [answer.value]));
    const distribution: StatementResult["distribution"] = [0, 0, 0, 0, 0];
    for (const value of values) distribution[value - 1]! += 1;
    statements[id] = {
      average: average(values),
      distribution,
      unsure: own.length - values.length,
      spread: spread(values),
    };
  }
  return { respondents, dimensions, statements };
}

export type DimensionScores = Record<Dimension, number | null>;

export const scoresOf = (results: Pick<RoundResults, "dimensions">): DimensionScores =>
  Object.fromEntries(DIMENSIONS.map((key) => [key, results.dimensions[key].score])) as DimensionScores;

/** One person's own scores, shown only to that person. */
export const ownScores = (answers: readonly ScoredAnswer[]): DimensionScores =>
  scoresOf({ dimensions: dimensionResults(answers) });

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
