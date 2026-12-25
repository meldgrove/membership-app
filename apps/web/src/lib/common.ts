import { useCallback } from "react";
import { toast } from "sonner";
import type { CheckInState, Effort, RunOutcome } from "@membership/shared/api/member";
import type { MemberRole } from "@membership/shared/roles";
import { useErrorMessage } from "@membership/client/errors";
import { defineMessages } from "@membership/client/i18n";

/** Words used on more than one page. */
export const common = defineMessages({
  de: {
    cancel: "Abbrechen",
    save: "Speichern",
    saved: "Gespeichert",
    back: "Zurück",
    toStart: "Zur Übersicht",
    notFound: "Diese Seite gibt es nicht",
    notFoundText: "Vielleicht ist der Link alt oder unvollständig.",
    failed: "Das hat nicht geklappt",
    retry: "Erneut versuchen",
    focus: "Fokus",
    dimension: "Bereich",
    now: "Jetzt",
    before: "Runde davor",
    change: "Veränderung",
    peers: "Andere",
    peersLong: "Andere Organisationen",
    you: "Du",
    higher: "höher",
    lower: "niedriger",
    same: "gleich",
    noValue: "Kein Wert",
    round: "Runde {number}",
    respondents: "{count} von {of} Personen",
    optional: "(freiwillig)",
    formerPerson: "Nicht mehr dabei",
  },
  en: {
    cancel: "Cancel",
    save: "Save",
    saved: "Saved",
    back: "Back",
    toStart: "Go to the overview",
    notFound: "This page does not exist",
    notFoundText: "The link may be old or incomplete.",
    failed: "That did not work",
    retry: "Try again",
    focus: "Focus",
    dimension: "Area",
    now: "Now",
    before: "Round before",
    change: "Change",
    peers: "Others",
    peersLong: "Other organizations",
    you: "You",
    higher: "higher",
    lower: "lower",
    same: "the same",
    noValue: "No value",
    round: "Round {number}",
    respondents: "{count} of {of} people",
    optional: "(optional)",
    formerPerson: "No longer here",
  },
});

const roles: Record<`role_${MemberRole}`, string> = { role_lead: "Leitung", role_member: "Mitglied" };
const efforts: Record<`effort_${Effort}`, string> = {
  effort_small: "Wenig Aufwand",
  effort_medium: "Mittlerer Aufwand",
  effort_large: "Viel Aufwand",
};
const outcomes: Record<`outcome_${RunOutcome}`, string> = {
  outcome_worked: "Hat funktioniert",
  outcome_partly: "Hat teils funktioniert",
  outcome_not: "Hat nicht funktioniert",
};
const checkIns: Record<`state_${CheckInState}`, string> = {
  state_on_track: "Läuft gut",
  state_difficult: "Ist schwierig",
  state_stuck: "Wir stecken fest",
};

/** Names of the values that the API uses. */
export const labels = defineMessages({
  de: { ...roles, ...efforts, ...outcomes, ...checkIns, running: "Läuft", stopped: "Vorzeitig beendet" },
  en: {
    role_lead: "Lead",
    role_member: "Member",
    effort_small: "Little effort",
    effort_medium: "Some effort",
    effort_large: "A lot of effort",
    outcome_worked: "It worked",
    outcome_partly: "Partly worked",
    outcome_not: "Did not work",
    state_on_track: "Going well",
    state_difficult: "Difficult",
    state_stuck: "We are stuck",
    running: "Running",
    stopped: "Ended early",
  },
});

export function useErrorToast() {
  const message = useErrorMessage();
  return useCallback((error: unknown) => void toast.error(message(error)), [message]);
}
