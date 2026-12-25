import { describe, expect, it } from "vitest";
import { snoozeDates } from "./snooze";

describe("snoozeDates", () => {
  it("offers tomorrow and the next Monday", () => {
    // A Friday.
    expect(snoozeDates(new Date(2026, 11, 25, 23, 30))).toEqual({
      tomorrow: "2026-12-26",
      nextWeek: "2026-12-28",
    });
  });
  it("means the Monday after on a Monday, and tomorrow on a Sunday", () => {
    expect(snoozeDates(new Date(2026, 11, 28)).nextWeek).toBe("2027-01-04");
    expect(snoozeDates(new Date(2026, 11, 27)).nextWeek).toBe("2026-12-28");
  });
  it("crosses the end of a year and the change of the clocks", () => {
    expect(snoozeDates(new Date(2026, 11, 31)).tomorrow).toBe("2027-01-01");
    expect(snoozeDates(new Date(2027, 2, 27, 12)).tomorrow).toBe("2027-03-28");
    expect(snoozeDates(new Date(2027, 2, 28, 12)).tomorrow).toBe("2027-03-29");
  });
});
