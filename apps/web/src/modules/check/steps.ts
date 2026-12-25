import { DIMENSIONS, type Dimension } from "@membership/shared/dimensions";
import type { Statement } from "@membership/shared/api/member";
import type { Answers } from "./answer-queue";

export type Step = { dimension: Dimension; statements: Statement[] };
/** Where someone is in the questionnaire: before it, in one dimension, or at the end. */
export type Place = "intro" | Dimension | "review";

/** One step per dimension that has statements, in the fixed order. */
export const stepsOf = (statements: readonly Statement[]): Step[] =>
  DIMENSIONS.map((dimension) => ({
    dimension,
    statements: statements.filter((statement) => statement.dimension === dimension),
  })).filter((step) => step.statements.length > 0);

/** "Don't know" and "doesn't apply" count as answers. */
export const missingIn = (step: Step, answers: Answers) =>
  step.statements.filter((statement) => !(statement.id in answers));

/** Where to go on: the first step with something missing, or the end. Nothing answered yet: the start. */
export function resumeAt(steps: readonly Step[], answers: Answers): Place {
  if (Object.keys(answers).length === 0) return "intro";
  return steps.find((step) => missingIn(step, answers).length > 0)?.dimension ?? "review";
}

/** The places before and after this one. */
export function neighbors(steps: readonly Step[], place: Place): { previous?: Place; next?: Place } {
  const places: Place[] = ["intro", ...steps.map((step) => step.dimension), "review"];
  const index = places.indexOf(place);
  return { previous: places[index - 1], next: places[index + 1] };
}
