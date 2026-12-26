import { useCallback } from "react";
import { ApiError } from "./api";
import { defineMessages, useT } from "./i18n";

/** What people read for each error code of the server. */
const messages = defineMessages({
  de: {
    unknown: "Etwas ist schiefgegangen. Versuche es noch einmal.",
    offline: "Keine Verbindung. Prüfe dein Internet und versuche es noch einmal.",
    unauthorized: "Deine Anmeldung ist abgelaufen. Melde dich neu an.",
    forbidden: "Dafür fehlt dir die Berechtigung.",
    not_found: "Das gibt es nicht oder nicht mehr.",
    validation_error: "Prüfe die markierten Felder.",
    membership_inactive: "Die Mitgliedschaft ist nicht aktiv. Du kannst alles lesen, aber nichts ändern.",
    round_open: "Es läuft schon eine Runde.",
    round_closed: "Diese Runde ist beendet.",
    no_statements: "Der KI-Check hat gerade keine Aussagen. Schreib uns unter Hilfe.",
    no_seats: "Alle Plätze sind vergeben.",
    email_taken: "Mit dieser E-Mail-Adresse gibt es schon ein Konto.",
    last_lead: "Die Organisation braucht mindestens eine Leitung.",
    last_superadmin: "Mindestens eine Person muss Superadmin bleiben.",
    in_use: "Das ist in Gebrauch und lässt sich nicht löschen.",
    run_finished: "Dieses Experiment ist schon beendet.",
    already_running: "Dieses Experiment läuft bei euch schon.",
    password_needed: "Gib das Passwort ein, auch wenn schon eines gespeichert war.",
    mail_connection: "Der Mailserver ist nicht erreichbar. Prüfe Adresse und Port.",
    mail_tls: "Keine sichere Verbindung zum Mailserver. Prüfe Port, Verschlüsselung und Zertifikat.",
    mail_auth: "Der Mailserver lehnt Benutzer oder Passwort ab.",
    mail_refused: "Der Mailserver nimmt die Test-E-Mail nicht an. Prüfe die Absenderadresse.",
    too_many: "Zu viele Versuche. Warte kurz.",
    passkey_failed: "Dieser Passkey hat nicht funktioniert. Versuche es noch einmal.",
    code_wrong: "Dieser Code stimmt nicht. Prüfe die Ziffern.",
    code_used_up: "Dieser Code gilt nicht mehr. Lass dir einen neuen schicken.",
    backup_code_wrong: "Dieser Backup-Code stimmt nicht, oder du hast ihn schon benutzt.",
    confirmation_required: "Deine Bestätigung ist abgelaufen. Bestätige noch einmal, dass du es bist.",
  },
  en: {
    unknown: "Something went wrong. Try again.",
    offline: "No connection. Check your internet and try again.",
    unauthorized: "Your session has ended. Sign in again.",
    forbidden: "You do not have permission for this.",
    not_found: "This does not exist, or no longer does.",
    validation_error: "Check the highlighted fields.",
    membership_inactive: "The membership is not active. You can read everything but change nothing.",
    round_open: "A round is already open.",
    round_closed: "This round has ended.",
    no_statements: "The AI check has no statements right now. Write to us under Help.",
    no_seats: "All seats are taken.",
    email_taken: "There is already an account with this email address.",
    last_lead: "The organization needs at least one lead.",
    last_superadmin: "There must be at least one superadmin.",
    in_use: "This is in use and cannot be deleted.",
    run_finished: "This experiment has already ended.",
    already_running: "You are already running this experiment.",
    password_needed: "Enter the password, even if one was saved before.",
    mail_connection: "The mail server cannot be reached. Check the address and the port.",
    mail_tls: "No secure connection to the mail server. Check port, encryption and certificate.",
    mail_auth: "The mail server rejects the user or the password.",
    mail_refused: "The mail server does not accept the test email. Check the sender address.",
    too_many: "Too many attempts. Wait a moment.",
    passkey_failed: "This passkey did not work. Try again.",
    code_wrong: "This code is wrong. Check the digits.",
    code_used_up: "This code no longer works. Ask for a new one.",
    backup_code_wrong: "This backup code is wrong, or you have used it before.",
    confirmation_required: "Your confirmation has expired. Confirm again that it is you.",
  },
});

export function useErrorMessage() {
  const t = useT(messages);
  return useCallback(
    (error: unknown): string => {
      if (error instanceof TypeError) return t("offline");
      if (!(error instanceof ApiError)) return t("unknown");
      if (error.status === 429) return t("too_many");
      return error.code in messages.de ? t(error.code as keyof (typeof messages)["de"]) : t("unknown");
    },
    [t],
  );
}
