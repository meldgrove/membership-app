import { DIMENSION_LABELS, DIMENSIONS, type Locale } from "@membership/shared/dimensions";
import { dayOf } from "../core/dates";
import type { closedRounds } from "./results";

const HEADER: Record<Locale, string[]> = {
  de: [
    "Organisation",
    "Runde",
    "Beendet am",
    "Teilgenommen",
    "Eingeladen",
    "Dimension",
    "Wert (1 bis 5)",
    "Antworten",
    "Weiß nicht",
  ],
  en: [
    "Organization",
    "Round",
    "Closed on",
    "Respondents",
    "Invited",
    "Dimension",
    "Score (1 to 5)",
    "Answers",
    "Don't know",
  ],
};

/** One field. Spreadsheets run a text that begins like a formula, so it gets an apostrophe in front. */
export function csvField(value: string | number): string {
  const text = typeof value === "string" && /^\s*[=+\-@]/.test(value) ? `'${value}` : String(value);
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Scores per round and dimension, for a spreadsheet. A missing score stays empty. */
export function resultsCsv(
  organization: string,
  rounds: Awaited<ReturnType<typeof closedRounds>>,
  locale: Locale,
): string {
  const decimal = (value: number) => value.toFixed(2).replace(".", locale === "de" ? "," : ".");
  const rows = rounds.flatMap((round) =>
    DIMENSIONS.map((dimension) => {
      const { score, answers, unsure } = round.results.dimensions[dimension];
      return [
        organization,
        round.number,
        dayOf(round.closedAt),
        round.results.respondents,
        round.invited ?? round.results.respondents,
        DIMENSION_LABELS[dimension][locale],
        score === null ? "" : decimal(score),
        answers,
        unsure,
      ];
    }),
  );
  // The byte order mark tells Excel that the file is UTF-8.
  return `\uFEFF${[HEADER[locale], ...rows].map((row) => `${row.map(csvField).join(";")}\r\n`).join("")}`;
}
