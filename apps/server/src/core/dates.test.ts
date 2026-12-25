import { expect, it } from "vitest";
import { addDays, addMonths, daysBetween, today } from "./dates";

it("adds months without skipping a short month", () => {
  expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
  expect(addMonths("2026-10-15", 3)).toBe("2027-01-15");
});

it("counts days across a clock change", () => {
  expect(addDays("2027-03-27", 2)).toBe("2027-03-29");
  expect(daysBetween("2027-03-27", "2027-03-29")).toBe(2);
});

it("uses the configured time zone for today", () => {
  expect(today(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
});
