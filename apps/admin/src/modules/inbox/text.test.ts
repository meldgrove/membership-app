import { describe, expect, it } from "vitest";
import { INBOX_TYPES, type InboxItem, type InboxType } from "@membership/shared/api/admin";
import { inboxText } from "./text";

type Item = Pick<InboxItem, "type" | "organization" | "person" | "data">;
const organization = { id: "o", name: "Beispielwerk e. V." };
const person = { id: "p", name: "Kim Beispiel", email: "kim@example.org" };
const ITEMS: Record<InboxType, Item["data"]> = {
  message: { subject: "Rechnung", excerpt: "Hallo zusammen, …" },
  invitation_unanswered: { days: 9 },
  experiment_stuck: { titleDe: "Prompt-Runde", titleEn: "Prompt circle", reason: "stuck" },
  membership_ending: { endsOn: "2027-01-31" },
  email_failed: { kind: "invitation", recipient: "kim@example.org", error: "550 No such user" },
};
const item = (type: InboxType, changes: Partial<Item> = {}): Item => ({
  type,
  organization,
  person,
  data: ITEMS[type],
  ...changes,
});

describe("inboxText", () => {
  it.each(INBOX_TYPES)("has a complete sentence and a next step for %s in both languages", (type) => {
    for (const locale of ["de", "en"] as const) {
      const { what, todo } = inboxText(item(type), locale);
      expect(what).toMatch(/[.!?”“]$/);
      expect(todo).toMatch(/\.$/);
      expect(`${what} ${todo}`).not.toMatch(/[{}]|undefined|null|–/);
    }
  });

  it("tells a stuck experiment from a silent one, and one without an owner", () => {
    const overdue = { ...ITEMS.experiment_stuck, reason: "overdue" };
    expect(inboxText(item("experiment_stuck"), "de").what).toContain("„Prompt-Runde“ kommt nicht voran");
    expect(inboxText(item("experiment_stuck", { data: overdue }), "en").what).toContain(
      "check-in for the experiment “Prompt circle” is long overdue",
    );
    expect(inboxText(item("experiment_stuck", { person: null }), "de").todo).toBe(
      "Frage die Leitung, was hilft.",
    );
  });

  it("falls back to the address of a person without a name", () => {
    const unnamed = { ...person, name: "" };
    expect(inboxText(item("invitation_unanswered", { person: unnamed }), "de").what).toContain(
      "kim@example.org hat die Einladung seit 9 Tagen nicht angenommen",
    );
  });

  it("shows the message's beginning and the mail server's answer as details", () => {
    expect(inboxText(item("message"), "de").detail).toBe("Hallo zusammen, …");
    expect(inboxText(item("email_failed"), "de")).toMatchObject({
      what: "Die E-Mail „Einladung“ an kim@example.org kam nicht an.",
      detail: "550 No such user",
    });
  });
});
