import type { LogCategory, LogEntry } from "@membership/shared/api/admin";
import {
  DIMENSION_LABELS,
  type Dimension,
  type Locale,
  type LocalizedText,
} from "@membership/shared/dimensions";
import type { LogAction } from "@membership/shared/log-actions";

/**
 * A sentence for everything the log can hold: {who} did it, {what} it was
 * about. TypeScript complains when an action has no text.
 */
export const LOG_TEXTS: Record<LogAction, LocalizedText> = {
  "member.joined": {
    de: "{who} ist zum ersten Mal in der Community",
    en: "{who} joined the community",
  },
  "member.invited": { de: "{who} hat {what} eingeladen", en: "{who} invited {what}" },
  "member.invited_again": {
    de: "{who} hat {what} noch einmal eingeladen",
    en: "{who} invited {what} again",
  },
  "member.made_lead": {
    de: "{who} hat {what} zur Leitung gemacht",
    en: "{who} made {what} a lead",
  },
  "member.made_member": {
    de: "{who} hat {what} die Leitung entzogen",
    en: "{who} removed {what} as lead",
  },
  "member.removed": { de: "{who} hat {what} entfernt", en: "{who} removed {what}" },
  "sign_in.email": {
    de: "{who} hat sich mit einem Code per E-Mail angemeldet",
    en: "{who} signed in with an email code",
  },
  "sign_in.passkey": {
    de: "{who} hat sich mit einem Passkey angemeldet",
    en: "{who} signed in with a passkey",
  },
  "sign_in.admin": {
    de: "{who} hat sich im Admin-Bereich angemeldet",
    en: "{who} signed in to the admin area",
  },
  "passkey.added": { de: "{who} hat einen Passkey hinzugefügt", en: "{who} added a passkey" },
  "passkey.removed": { de: "{who} hat einen Passkey entfernt", en: "{who} removed a passkey" },
  "backup_codes.created": {
    de: "{who} hat neue Backup-Codes erstellt",
    en: "{who} created new backup codes",
  },
  "backup_codes.used": {
    de: "{who} hat einen Backup-Code benutzt",
    en: "{who} used a backup code",
  },
  "round.opened": { de: "{who} hat Runde {what} gestartet", en: "{who} opened round {what}" },
  "round.closed": { de: "{who} hat Runde {what} beendet", en: "{who} closed round {what}" },
  "focus.changed": {
    de: "{who} hat den Fokus geändert: {what}",
    en: "{who} changed the focus: {what}",
  },
  "experiment.started": {
    de: "{who} hat das Experiment „{what}“ gestartet",
    en: "{who} started the experiment “{what}”",
  },
  "experiment.finished": {
    de: "{who} hat das Experiment „{what}“ beendet",
    en: "{who} finished the experiment “{what}”",
  },
  "support.message_sent": {
    de: "{who} hat eine Nachricht an das Team geschrieben",
    en: "{who} wrote a message to the team",
  },
  "support.replied": {
    de: "{who} hat auf eine Nachricht geantwortet",
    en: "{who} replied to a message",
  },
  "support.closed": { de: "{who} hat ein Gespräch abgeschlossen", en: "{who} closed a conversation" },
  "support.reopened": { de: "{who} hat ein Gespräch wieder geöffnet", en: "{who} reopened a conversation" },
  "organization.created": {
    de: "{who} hat die Organisation {what} angelegt",
    en: "{who} added the organization {what}",
  },
  "organization.updated": {
    de: "{who} hat die Mitgliedschaft von {what} geändert",
    en: "{who} changed the membership of {what}",
  },
  "organization.paused": {
    de: "{who} hat die Mitgliedschaft von {what} pausiert",
    en: "{who} paused the membership of {what}",
  },
  "organization.resumed": {
    de: "{who} hat die Mitgliedschaft von {what} fortgesetzt",
    en: "{who} resumed the membership of {what}",
  },
  "organization.deleted": {
    de: "{who} hat die Organisation {what} gelöscht",
    en: "{who} deleted the organization {what}",
  },
  "content.statement_created": {
    de: "{who} hat eine Aussage hinzugefügt: „{what}“",
    en: "{who} added a statement: “{what}”",
  },
  "content.statement_updated": {
    de: "{who} hat eine Aussage geändert: „{what}“",
    en: "{who} changed a statement: “{what}”",
  },
  "content.statement_deleted": {
    de: "{who} hat eine Aussage gelöscht: „{what}“",
    en: "{who} deleted a statement: “{what}”",
  },
  "content.statements_reordered": {
    de: "{who} hat die Aussagen neu geordnet: {what}",
    en: "{who} reordered the statements: {what}",
  },
  "content.experiment_created": {
    de: "{who} hat das Experiment „{what}“ angelegt",
    en: "{who} added the experiment “{what}”",
  },
  "content.experiment_updated": {
    de: "{who} hat das Experiment „{what}“ geändert",
    en: "{who} changed the experiment “{what}”",
  },
  "content.experiment_deleted": {
    de: "{who} hat das Experiment „{what}“ gelöscht",
    en: "{who} deleted the experiment “{what}”",
  },
  "settings.updated": {
    de: "{who} hat die Einstellungen der Runden geändert",
    en: "{who} changed the round settings",
  },
  "settings.email_updated": {
    de: "{who} hat den E-Mail-Versand geändert: {what}",
    en: "{who} changed how emails are sent: {what}",
  },
  "settings.email_reset": {
    de: "{who} hat den E-Mail-Versand auf die Vorgabe des Servers zurückgesetzt",
    en: "{who} reset how emails are sent to the server's default",
  },
  "admin.added": {
    de: "{who} hat {what} Zugang zum Admin-Bereich gegeben",
    en: "{who} gave {what} access to the admin area",
  },
  "admin.role_changed": {
    de: "{who} hat die Admin-Rolle von {what} geändert",
    en: "{who} changed the admin role of {what}",
  },
  "admin.removed": {
    de: "{who} hat {what} den Zugang zum Admin-Bereich entzogen",
    en: "{who} removed the admin access of {what}",
  },
};

export const LOG_CATEGORY_LABELS: Record<LogCategory, LocalizedText> = {
  admin: { de: "Admin-Team", en: "Admin team" },
  member: { de: "Mitglieder", en: "Members" },
  security: { de: "Sicherheit", en: "Security" },
  system: { de: "System", en: "System" },
};

const THE_APP: LocalizedText = { de: "Die App", en: "The app" };
const NO_FOCUS: LocalizedText = { de: "kein Bereich", en: "no area" };

/** What an entry is about, as people read it: a round's number, the names of dimensions, a name. */
function subjectText({ action, subject, organization }: LogEntry, locale: Locale): string {
  if (action === "focus.changed" || action === "content.statements_reordered")
    return subject
      ? subject
          .split(", ")
          .map((key) => DIMENSION_LABELS[key as Dimension]?.[locale] ?? key)
          .join(", ")
      : NO_FOCUS[locale];
  if (action === "round.opened" || action === "round.closed") return subject?.replace(/^#/, "") || "–";
  return subject || organization?.name || "–";
}

export function logText(entry: LogEntry, locale: Locale): string {
  const template = (LOG_TEXTS as Record<string, LocalizedText | undefined>)[entry.action];
  // An entry of a newer or older version of the app.
  if (!template)
    return [entry.actor ?? THE_APP[locale], entry.action, entry.subject].filter(Boolean).join(" · ");
  const values = { who: entry.actor ?? THE_APP[locale], what: subjectText(entry, locale) };
  return template[locale].replace(/\{(who|what)\}/g, (_match, key: "who" | "what") => values[key]);
}
