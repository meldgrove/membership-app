import { describe, expect, it } from "vitest";
import { inboxSearch } from "@/modules/inbox/filters";
import { logSearch } from "@/modules/log/filters";
import { memberSearch } from "@/modules/members/filters";
import { organizationSearch } from "@/modules/organizations/filters";
import { pageRange, withFilters } from "./search";

describe("filters in the address", () => {
  it("keeps what makes sense", () => {
    expect(inboxSearch.parse({ status: "snoozed", type: "message", mine: true, page: 2 })).toEqual({
      status: "snoozed",
      type: "message",
      mine: true,
      page: 2,
    });
    expect(logSearch.parse({ category: "security", from: "2026-12-01", to: "2026-12-31" })).toEqual({
      category: "security",
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  it("drops the rest instead of failing", () => {
    const dropped = (value: object) => JSON.parse(JSON.stringify(value)) as unknown;
    expect(dropped(inboxSearch.parse({ status: "later", type: 4, mine: "maybe", page: 0 }))).toEqual({});
    expect(dropped(logSearch.parse({ from: "yesterday", to: "2026-02-30", organizationId: "1" }))).toEqual(
      {},
    );
    expect(dropped(memberSearch.parse({ status: "gone", role: "boss", page: "x", q: "  " }))).toEqual({});
  });

  it("reads a search text that looks like a number, and cuts a long one", () => {
    expect(organizationSearch.parse({ q: 2026 }).q).toBe("2026");
    expect(organizationSearch.parse({ q: "a".repeat(300) }).q).toHaveLength(100);
  });

  it("goes back to the first page when a filter changes", () => {
    expect(withFilters({ q: "a", page: 4 }, { q: "b" })).toEqual({ q: "b", page: undefined });
    expect(pageRange(undefined)).toEqual({ limit: 50, offset: 0 });
    expect(pageRange(3)).toEqual({ limit: 50, offset: 100 });
  });
});
