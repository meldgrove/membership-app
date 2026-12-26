import { config } from "../config";

// The time zone is fixed for the process. Reuse the formatter across requests
// and when checking every organization's dates in a scheduled job.
let calendar: Intl.DateTimeFormat | undefined;

/** Calendar dates are YYYY-MM-DD strings in TIME_ZONE. */
export function today(now = new Date()): string {
  calendar ??= new Intl.DateTimeFormat("sv-SE", { timeZone: config().TIME_ZONE, dateStyle: "short" });
  return calendar.format(now);
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** The same day some months later, or that month's last day (31 January + 1 month = 28 February). */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** The calendar day of a moment. */
export const dayOf = (moment: Date) => today(moment);
