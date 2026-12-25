import { useMemo } from "react";
import type { Locale } from "@membership/shared/dimensions";
import { roundScore } from "@membership/shared/scoring";
import { useLocale } from "./i18n";

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
];

export function createFormatter(locale: Locale, now: () => number = Date.now) {
  const tag = locale === "de" ? "de-DE" : "en-GB";
  const numeric = { day: "2-digit", month: "2-digit", year: "numeric" } as const;
  const date = new Intl.DateTimeFormat(tag, { ...numeric, timeZone: "UTC" });
  const localDate = new Intl.DateTimeFormat(tag, numeric);
  const dateTime = new Intl.DateTimeFormat(tag, { ...numeric, hour: "2-digit", minute: "2-digit" });
  const month = new Intl.DateTimeFormat(tag, { month: "short", year: "2-digit", timeZone: "UTC" });
  const number = new Intl.NumberFormat(tag);
  const score = new Intl.NumberFormat(tag, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const change = new Intl.NumberFormat(tag, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  });
  const percent = new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 0 });
  const relative = new Intl.RelativeTimeFormat(tag, { numeric: "auto" });
  return {
    /** A calendar date (YYYY-MM-DD) or the day of an ISO moment. */
    date: (value: string) =>
      value.length === 10 ? date.format(new Date(`${value}T00:00:00Z`)) : localDate.format(new Date(value)),
    dateTime: (iso: string) => dateTime.format(new Date(iso)),
    /** "YYYY-MM" as a short month. */
    month: (value: string) => month.format(new Date(`${value}-01T00:00:00Z`)),
    number: (value: number) => number.format(value),
    percent: (share: number) => percent.format(share),
    /** A score with one decimal; "–" without one. */
    score: (value: number | null | undefined) => (value == null ? "–" : score.format(roundScore(value))),
    /** The difference of the two scores as shown, with a sign; null when one is missing. */
    change: (current: number | null, previous: number | null) =>
      current === null || previous === null
        ? null
        : change.format(roundScore(roundScore(current) - roundScore(previous))),
    /** "vor 3 Minuten", "yesterday". */
    relative: (iso: string) => {
      const seconds = Math.round((new Date(iso).getTime() - now()) / 1000);
      const [unit, size] = UNITS.find(([, length]) => Math.abs(seconds) >= length) ?? UNITS.at(-1)!;
      return relative.format(Math.round(seconds / size), unit);
    },
    /** A calendar date in words, counted in whole days: "heute", "gestern", "vor 3 Wochen". */
    day: (value: string) => {
      const current = new Date(now());
      const days = Math.round(
        (Date.parse(`${value}T00:00:00Z`) -
          Date.UTC(current.getFullYear(), current.getMonth(), current.getDate())) /
          86_400_000,
      );
      const [unit, size] = UNITS.find(([, length]) => Math.abs(days) * 24 * 3600 >= length) ?? UNITS[3]!;
      return relative.format(Math.round((days * 24 * 3600) / size), unit);
    },
  };
}
export type Formatter = ReturnType<typeof createFormatter>;

export function useFormatter(): Formatter {
  const locale = useLocale();
  return useMemo(() => createFormatter(locale), [locale]);
}
