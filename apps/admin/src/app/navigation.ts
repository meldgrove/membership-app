import type { AdminRole } from "@membership/shared/roles";
import { defineMessages } from "@membership/client/i18n";

export const navMessages = defineMessages({
  de: {
    overview: "Übersicht",
    inbox: "Posteingang",
    community: "Community",
    organizations: "Organisationen",
    members: "Mitglieder",
    analytics: "Auswertung",
    content: "Inhalte",
    statements: "Aussagen",
    experiments: "Experimente",
    management: "Verwaltung",
    admins: "Admins",
    rounds: "Runden",
    integrations: "Integrationen",
    log: "Protokoll",
    profile: "Einstellungen",
    message: "Nachricht",
    newExperiment: "Neues Experiment",
    toApp: "Zur Twinebrook-App",
    organization: "Organisation",
    member: "Mitglied",
  },
  en: {
    overview: "Overview",
    inbox: "Inbox",
    community: "Community",
    organizations: "Organizations",
    members: "Members",
    analytics: "Analytics",
    content: "Content",
    statements: "Statements",
    experiments: "Experiments",
    management: "Management",
    admins: "Admins",
    rounds: "Rounds",
    integrations: "Integrations",
    log: "Log",
    profile: "Settings",
    message: "Message",
    newExperiment: "New experiment",
    toApp: "Go to the Twinebrook app",
    organization: "Organization",
    member: "Member",
  },
});
export type NavKey = keyof typeof navMessages.de;

/** `shortcut`: "G then this letter" opens the page; `match`: more paths that belong to it. */
type NavEntry = { key: NavKey; href: string; shortcut?: string; match?: string[] };
export const NAVIGATION: { key?: NavKey; role?: AdminRole; items: NavEntry[] }[] = [
  {
    items: [
      { key: "overview", href: "/", shortcut: "o" },
      { key: "inbox", href: "/inbox", shortcut: "i", match: ["/support"] },
    ],
  },
  {
    key: "community",
    items: [
      { key: "organizations", href: "/organizations" },
      { key: "members", href: "/members", shortcut: "m" },
      { key: "analytics", href: "/analytics", shortcut: "a" },
    ],
  },
  {
    key: "content",
    items: [
      { key: "statements", href: "/content/statements" },
      { key: "experiments", href: "/content/experiments", shortcut: "e" },
    ],
  },
  {
    key: "management",
    role: "superadmin",
    items: [
      { key: "admins", href: "/settings/admins" },
      { key: "rounds", href: "/settings/rounds" },
      { key: "integrations", href: "/settings/integrations" },
      { key: "log", href: "/log" },
    ],
  },
];

export type CrumbKey = { key: NavKey; href?: string } | { record: string };

/** Where a page sits: its item in the sidebar, then the record. Records are named by the layout. */
export function crumbsFor(pathname: string): CrumbKey[] {
  const items = NAVIGATION.flatMap((group) => group.items);
  if (pathname === "/profile") return [{ key: "profile" }];
  const support = /^\/support\/(.+)$/.exec(pathname);
  if (support) return [{ key: "inbox", href: "/inbox" }, { record: support[1]! }];
  const item = items.find(
    ({ href }) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)),
  );
  if (!item) return [];
  if (pathname === item.href) return [{ key: item.key }];
  const rest = pathname.slice(item.href.length + 1);
  const parent = { key: item.key, href: item.href };
  return rest === "new" ? [parent, { key: "newExperiment" }] : [parent, { record: rest }];
}
