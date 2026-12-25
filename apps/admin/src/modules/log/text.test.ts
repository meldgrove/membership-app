import { describe, expect, it } from "vitest";
import type { LogEntry } from "@membership/shared/api/admin";
import { LOG_ACTIONS } from "@membership/shared/log-actions";
import { LOG_TEXTS, logText } from "./text";

const entry = (changes: Partial<LogEntry>): LogEntry => ({
  id: "1",
  at: "2026-12-20T10:00:00.000Z",
  category: "admin",
  action: "member.invited",
  actor: "Alex Beispiel",
  organization: { id: "o", name: "Beispielwerk e. V." },
  subject: "kim@example.org",
  ...changes,
});

describe("logText", () => {
  it("has a text for every action in both languages, and none too many", () => {
    expect(Object.keys(LOG_TEXTS).sort()).toEqual([...LOG_ACTIONS].sort());
    for (const action of LOG_ACTIONS)
      for (const locale of ["de", "en"] as const) {
        const text = logText(entry({ action }), locale);
        expect(text).toMatch(/^Alex Beispiel /);
        expect(text).not.toMatch(/[{}]/);
      }
  });

  it("reads as a sentence", () => {
    expect(logText(entry({}), "de")).toBe("Alex Beispiel hat kim@example.org eingeladen");
    expect(logText(entry({ action: "round.opened", subject: "#3" }), "en")).toBe(
      "Alex Beispiel opened round 3",
    );
    expect(logText(entry({ action: "round.closed", actor: null, subject: "#3" }), "de")).toBe(
      "Die App hat Runde 3 beendet",
    );
  });

  it("translates the dimensions and uses the organization when nothing else is named", () => {
    expect(logText(entry({ action: "focus.changed", subject: "people, assets" }), "de")).toBe(
      "Alex Beispiel hat den Fokus geändert: Menschen, Ressourcen",
    );
    expect(logText(entry({ action: "focus.changed", subject: "" }), "en")).toContain("no area");
    expect(logText(entry({ action: "organization.paused", subject: null }), "de")).toBe(
      "Alex Beispiel hat die Mitgliedschaft von Beispielwerk e. V. pausiert",
    );
  });

  it("keeps special characters of names, and shows an unknown action as it is", () => {
    expect(logText(entry({ subject: "$& {who}" }), "en")).toBe("Alex Beispiel invited $& {who}");
    expect(logText(entry({ action: "new.thing" }), "en")).toBe("Alex Beispiel · new.thing · kim@example.org");
  });
});
