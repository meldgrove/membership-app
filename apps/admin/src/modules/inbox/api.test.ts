import { describe, expect, it } from "vitest";
import type { Inbox, InboxItem } from "@membership/shared/api/admin";
import { changedInbox, changedItem } from "./api";

const item = (id: string, changes: Partial<InboxItem> = {}): InboxItem => ({
  id,
  type: "message",
  status: "open",
  organization: null,
  person: null,
  data: {},
  href: "/support/1",
  assignee: null,
  createdAt: "2026-12-20T10:00:00.000Z",
  snoozedUntil: null,
  doneAt: null,
  doneBy: null,
  ...changes,
});
const inbox = (items: InboxItem[]): Inbox => ({
  items,
  total: 12,
  counts: { open: 12, snoozed: 3, done: 40 },
  types: { message: 5 },
});

describe("changing an inbox item before the server answers", () => {
  it("takes a finished item off the list and moves the counts", () => {
    const [first, second] = [item("1"), item("2")];
    const result = changedInbox(inbox([first, second]), first, changedItem(first, { status: "done" }, []));
    expect(result.items).toEqual([second]);
    expect(result).toMatchObject({
      total: 11,
      counts: { open: 11, snoozed: 3, done: 41 },
      types: { message: 4 },
    });
  });

  it("is undone by the opposite change", () => {
    const before = item("1");
    const after = changedItem(before, { status: "snoozed", until: "2027-01-04" }, []);
    expect(after).toMatchObject({ status: "snoozed", snoozedUntil: "2027-01-04" });
    const back = changedInbox(changedInbox(inbox([before]), before, after), after, before);
    expect(back.counts).toEqual(inbox([]).counts);
    expect(back.types).toEqual({ message: 5 });
  });

  it("keeps an assigned item in place", () => {
    const names = [{ id: "a", name: "Alex" }];
    const before = item("1");
    const after = changedItem(before, { assigneeId: "a" }, names);
    expect(changedInbox(inbox([before]), before, after).items).toEqual([{ ...before, assignee: names[0] }]);
    expect(changedItem(after, { assigneeId: null }, names).assignee).toBeNull();
  });
});
