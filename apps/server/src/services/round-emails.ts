import type { Locale } from "@membership/shared/dimensions";
import { config } from "../config";
import type { EmailContent } from "../email/render";

type Email = EmailContent & { kind: string };
type Round = { number: number; dueOn: string; organization: string };

const link = (path: string) => new URL(path, config().APP_URL).toString();
const day = (date: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === "de" ? "de-DE" : "en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

export const REMINDERS_NOTE: Record<Locale, string> = {
  de: "Du möchtest solche E-Mails nicht? Schalte sie in den Einstellungen aus.",
  en: "Don't want these emails? Switch them off in the settings.",
};

export function roundOpenedEmail(locale: Locale, round: Round): Email {
  const action = { url: link("/check") };
  return locale === "de"
    ? {
        kind: "round_opened",
        subject: `Runde ${round.number}: Wo steht ${round.organization} mit KI?`,
        paragraphs: [
          "Hallo,",
          `für ${round.organization} läuft jetzt eine neue Runde. Beantworte die Aussagen bis zum ${day(round.dueOn, locale)}. Das dauert etwa zehn Minuten.`,
          "Deine Antworten siehst nur du. Alle anderen sehen nur gemeinsame Ergebnisse, sobald die Runde vorbei ist.",
        ],
        action: { ...action, label: "Jetzt antworten" },
        note: REMINDERS_NOTE.de,
      }
    : {
        kind: "round_opened",
        subject: `Round ${round.number}: where does ${round.organization} stand with AI?`,
        paragraphs: [
          "Hello,",
          `a new round has started for ${round.organization}. Please answer the statements by ${day(round.dueOn, locale)}. It takes about ten minutes.`,
          "Only you see your answers. Everyone else sees shared results only, once the round is over.",
        ],
        action: { ...action, label: "Answer now" },
        note: REMINDERS_NOTE.en,
      };
}

export function roundReminderEmail(locale: Locale, round: Round): Email {
  const action = { url: link("/check") };
  return locale === "de"
    ? {
        kind: "round_reminder",
        subject: `Noch bis ${day(round.dueOn, locale)}: deine Antworten fehlen`,
        paragraphs: [
          "Hallo,",
          `Runde ${round.number} für ${round.organization} endet am ${day(round.dueOn, locale)}. Von dir fehlen noch Antworten.`,
          "Was du schon beantwortet hast, ist gespeichert. Es zählt erst, wenn du deine Antworten abgibst.",
        ],
        action: { ...action, label: "Weiter antworten" },
        note: REMINDERS_NOTE.de,
      }
    : {
        kind: "round_reminder",
        subject: `Open until ${day(round.dueOn, locale)}: your answers are missing`,
        paragraphs: [
          "Hello,",
          `round ${round.number} for ${round.organization} ends on ${day(round.dueOn, locale)}. Your answers are still missing.`,
          "Anything you already answered is saved. It counts only once you submit your answers.",
        ],
        action: { ...action, label: "Continue" },
        note: REMINDERS_NOTE.en,
      };
}

export function resultsReadyEmail(locale: Locale, round: Omit<Round, "dueOn">): Email {
  const action = { url: link("/results") };
  return locale === "de"
    ? {
        kind: "results_ready",
        subject: `Die Ergebnisse von Runde ${round.number} sind da`,
        paragraphs: [
          "Hallo,",
          `Runde ${round.number} für ${round.organization} ist vorbei. Schaut euch gemeinsam an, wo ihr steht und was ihr als Nächstes ausprobieren wollt.`,
        ],
        action: { ...action, label: "Ergebnisse ansehen" },
        note: REMINDERS_NOTE.de,
      }
    : {
        kind: "results_ready",
        subject: `The results of round ${round.number} are ready`,
        paragraphs: [
          "Hello,",
          `round ${round.number} for ${round.organization} is over. Look at the results together: where you stand and what to try next.`,
        ],
        action: { ...action, label: "See the results" },
        note: REMINDERS_NOTE.en,
      };
}
