import type { Locale, LocalizedText } from "@membership/shared/dimensions";
import { config } from "../config";
import type { EmailContent } from "../email/render";
import { REMINDERS_NOTE } from "./round-emails";

export function checkInEmail(
  locale: Locale,
  run: { id: string; title: LocalizedText },
): EmailContent & { kind: string } {
  const url = new URL(`/experiments/runs/${run.id}`, config().APP_URL).toString();
  return locale === "de"
    ? {
        kind: "check_in",
        subject: `Wie läuft „${run.title.de}“?`,
        paragraphs: [
          "Hallo,",
          `heute ist ein kurzer Zwischenstand für euer Experiment „${run.title.de}“ dran: Läuft es, ist es schwierig oder hängt ihr fest?`,
          "Ein Klick und ein Satz reichen.",
        ],
        action: { label: "Zwischenstand eintragen", url },
        note: REMINDERS_NOTE.de,
      }
    : {
        kind: "check_in",
        subject: `How is “${run.title.en}” going?`,
        paragraphs: [
          "Hello,",
          `it is time for a short check-in on your experiment “${run.title.en}”: is it on track, difficult or stuck?`,
          "One click and one sentence are enough.",
        ],
        action: { label: "Add a check-in", url },
        note: REMINDERS_NOTE.en,
      };
}
