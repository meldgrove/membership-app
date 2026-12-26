import { DIMENSION_LABELS, DIMENSIONS, type Dimension, type Locale } from "@membership/shared/dimensions";
import { roundScore, weakestDimensions, type DimensionScores } from "@membership/shared/scoring";
import type { ClosedRound, RunDetail } from "@membership/shared/api/member";
import { config } from "../config";
import type { DbOrTx } from "../db/client";
import { averageScores, closedRounds, focusOf, toClosedRound } from "./results";
import { runRows, toRun } from "./runs";

export type ReportRun = Pick<
  RunDetail,
  "experiment" | "status" | "startedOn" | "finishedAt" | "lastCheckIn" | "outcome" | "goal" | "learning"
>;
export type ReportData = {
  appName: string;
  organization: string;
  round: ClosedRound;
  before: ClosedRound | null;
  peers: DimensionScores;
  focus: Dimension[];
  /** Running first, then newest. */
  runs: ReportRun[];
};

/** Everything the management report shows; null before the first closed round. */
export async function reportData(
  db: DbOrTx,
  organization: { id: string; name: string },
): Promise<ReportData | null> {
  const closed = await closedRounds(db, organization.id);
  const [round, before] = [closed.at(-1), closed.at(-2)];
  if (!round) return null;
  return {
    appName: config().APP_NAME,
    organization: organization.name,
    round: toClosedRound(round),
    before: before ? toClosedRound(before) : null,
    peers: await averageScores(db, organization.id),
    focus: await focusOf(db, organization.id),
    runs: (await runRows(db, organization.id)).map((row) => ({
      ...toRun(row),
      goal: row.run.goal,
      learning: row.run.learning,
    })),
  };
}

/** Numbers and dates as the report writes them. A minus is an en dash, because the font has no minus sign. */
export function reportFormat(locale: Locale) {
  const tag = locale === "de" ? "de-DE" : "en-GB";
  const digits = { minimumFractionDigits: 1, maximumFractionDigits: 1 } as const;
  const number = new Intl.NumberFormat(tag, digits);
  const signed = new Intl.NumberFormat(tag, { ...digits, signDisplay: "exceptZero" });
  const date = new Intl.DateTimeFormat(tag, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: config().TIME_ZONE,
  });
  return {
    score: (value: number | null) => (value === null ? "–" : number.format(roundScore(value))),
    change: (now: number | null, before: number | null | undefined) =>
      now === null || before == null ? "–" : signed.format(difference(now, before)).replace("-", "–"),
    date: (value: string) => date.format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value)),
  };
}

/** The difference of two scores as shown, so the numbers in a row add up. */
const difference = (now: number, before: number) => roundScore(roundScore(now) - roundScore(before));

/** The results in two or three sentences. */
export function summarize({ round, before }: Pick<ReportData, "round" | "before">, locale: Locale): string {
  const { score } = reportFormat(locale);
  const label = (dimension: Dimension) => DIMENSION_LABELS[dimension][locale];
  const de = locale === "de";
  const ranked = weakestDimensions(round.scores);
  const [lowest, highest] = [ranked[0], ranked.at(-1)];
  if (!lowest || !highest)
    return de
      ? "In dieser Runde gab es keine bewerteten Aussagen, also auch keine Werte."
      : "No statement was rated in this round, so there are no scores.";

  const now = (dimension: Dimension) => score(round.scores[dimension]);
  const sentences = [
    now(lowest) === now(highest)
      ? de
        ? `Alle Dimensionen mit Antworten liegen bei ${now(lowest)} von 5.`
        : `All dimensions with answers score ${now(lowest)} out of 5.`
      : de
        ? `Am höchsten liegt ${label(highest)} mit ${now(highest)} von 5, am niedrigsten ${label(lowest)} mit ${now(lowest)}.`
        : `${label(highest)} scores highest with ${now(highest)} out of 5, ${label(lowest)} lowest with ${now(lowest)}.`,
  ];
  if (!before) {
    sentences.push(
      de
        ? "Das war die erste Runde. Ab der nächsten zeigt der Bericht, was sich verändert hat."
        : "This was the first round. From the next one on, the report shows what has changed.",
    );
    return sentences.join(" ");
  }
  const changes = DIMENSIONS.flatMap((dimension) => {
    const [to, from] = [round.scores[dimension], before.scores[dimension]];
    return to === null || from === null ? [] : [{ dimension, from, change: difference(to, from) }];
  }).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const biggest = changes[0];
  if (biggest && biggest.change !== 0) {
    const [from, to] = [score(biggest.from), now(biggest.dimension)];
    sentences.push(
      de
        ? `Am stärksten verändert hat sich seit der Runde davor ${label(biggest.dimension)}: von ${from} auf ${to}.`
        : `The biggest change since the round before is in ${label(biggest.dimension)}: from ${from} to ${to}.`,
    );
  } else if (biggest) {
    sentences.push(
      de
        ? "Seit der Runde davor haben sich die Werte nicht verändert."
        : "The scores have not changed since the round before.",
    );
  }
  return sentences.join(" ");
}
