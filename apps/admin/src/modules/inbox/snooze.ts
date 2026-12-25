import { addDays, isoDate } from "@/lib/dates";

/** The days offered for putting an item aside: tomorrow and next Monday. */
export function snoozeDates(now = new Date()): { tomorrow: string; nextWeek: string } {
  const untilMonday = (8 - now.getDay()) % 7 || 7;
  return { tomorrow: isoDate(addDays(now, 1)), nextWeek: isoDate(addDays(now, untilMonday)) };
}
