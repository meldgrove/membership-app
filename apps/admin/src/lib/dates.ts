/** Calendar dates as YYYY-MM-DD, in the person's own time zone. */
export function isoDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const today = () => isoDate(new Date());

export const parseDate = (value: string) => new Date(`${value}T00:00:00`);

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** The last day of a year that starts on `start`. */
export function yearFrom(start: string): string {
  const date = parseDate(start);
  return isoDate(new Date(date.getFullYear() + 1, date.getMonth(), date.getDate() - 1));
}
