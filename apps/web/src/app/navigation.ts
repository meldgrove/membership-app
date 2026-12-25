import { defineMessages } from "@membership/client/i18n";

export const navMessages = defineMessages({
  de: {
    overview: "Übersicht",
    check: "KI-Check",
    results: "Ergebnisse",
    experiments: "Experimente",
    team: "Team",
    support: "Hilfe",
    settings: "Einstellungen",
    unread: "{count} ungelesene Antworten",
    unread_one: "1 ungelesene Antwort",
  },
  en: {
    overview: "Overview",
    check: "AI check",
    results: "Results",
    experiments: "Experiments",
    team: "Team",
    support: "Help",
    settings: "Settings",
    unread: "{count} unread answers",
    unread_one: "1 unread answer",
  },
});

export type NavKey = keyof (typeof navMessages)["de"];

/** The sidebar. `shortcut`: "G then this letter"; the same letters in both languages. */
export const NAVIGATION: { key: NavKey; href: string; shortcut?: string }[] = [
  { key: "overview", href: "/", shortcut: "o" },
  { key: "check", href: "/check", shortcut: "c" },
  { key: "results", href: "/results", shortcut: "e" },
  { key: "experiments", href: "/experiments", shortcut: "x" },
  { key: "team", href: "/team", shortcut: "t" },
  { key: "support", href: "/support", shortcut: "h" },
];
