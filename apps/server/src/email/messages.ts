import type { Locale } from "@membership/shared/dimensions";
import { config } from "../config";
import type { EmailContent } from "./render";

type Email = EmailContent & { kind: string };
const link = (path: string) => new URL(path, config().APP_URL).toString();

/** Emails around signing in. The other modules keep theirs next to their code. */
export function signInCodeEmail(locale: Locale, code: string): Email {
  const { APP_NAME } = config();
  return locale === "de"
    ? {
        kind: "sign_in_code",
        subject: `Dein Anmeldecode für ${APP_NAME}`,
        paragraphs: [`Mit diesem Code meldest du dich bei ${APP_NAME} an:`],
        code,
        note: "Der Code gilt 10 Minuten. Gib ihn nie weiter. Du wolltest dich nicht anmelden? Dann ignoriere diese E-Mail.",
      }
    : {
        kind: "sign_in_code",
        subject: `Your sign-in code for ${APP_NAME}`,
        paragraphs: [`Use this code to sign in to ${APP_NAME}:`],
        code,
        note: "The code works for 10 minutes. Never share it. If you did not want to sign in, ignore this email.",
      };
}

/** For a change to the passkeys. The same kind of email as a sign-in code: same limit, same care. */
export function confirmationCodeEmail(locale: Locale, code: string): Email {
  const { APP_NAME } = config();
  return locale === "de"
    ? {
        kind: "sign_in_code",
        subject: `Dein Bestätigungscode für ${APP_NAME}`,
        paragraphs: [`Mit diesem Code bestätigst du eine Änderung an deinen Passkeys bei ${APP_NAME}:`],
        code,
        note: "Der Code gilt 10 Minuten. Gib ihn nie weiter. Du wolltest nichts ändern? Dann ist jemand in deinem Konto angemeldet: Schreib uns.",
      }
    : {
        kind: "sign_in_code",
        subject: `Your confirmation code for ${APP_NAME}`,
        paragraphs: [`Use this code to confirm a change to your passkeys at ${APP_NAME}:`],
        code,
        note: "The code works for 10 minutes. Never share it. If you did not want to change anything, someone is signed in to your account: write to us.",
      };
}

/** An invitation carries no secret: signing in with a code from the invited address accepts it. */
export function invitationEmail(
  locale: Locale,
  invitation: { email: string; organization: string; invitedBy: string | null },
): Email {
  const { APP_NAME } = config();
  const { organization, invitedBy } = invitation;
  const url = link(`/sign-in?email=${encodeURIComponent(invitation.email)}`);
  return locale === "de"
    ? {
        kind: "invitation",
        subject: `Einladung zu ${APP_NAME} für ${organization}`,
        paragraphs: [
          "Hallo,",
          `${invitedBy ? `${invitedBy} lädt dich ein` : "du bist eingeladen"}, bei ${APP_NAME} für ${organization} mitzumachen.`,
          "Dort seht ihr, wo eure Organisation mit KI steht, was ihr als Nächstes ausprobieren könnt und wie ihr vorankommt.",
        ],
        action: { label: "Einladung annehmen", url },
        note: `Melde dich mit ${invitation.email} an. Du bekommst einen Code per E-Mail, ein Passwort brauchst du nicht.`,
      }
    : {
        kind: "invitation",
        subject: `Invitation to ${APP_NAME} for ${organization}`,
        paragraphs: [
          "Hello,",
          `${invitedBy ? `${invitedBy} invites you` : "you are invited"} to join ${APP_NAME} for ${organization}.`,
          "It shows where your organization stands with AI, what to try next and how you progress.",
        ],
        action: { label: "Accept the invitation", url },
        note: `Sign in with ${invitation.email}. You get a code by email and need no password.`,
      };
}

export function adminInvitationEmail(locale: Locale): Email {
  const { APP_NAME, ADMIN_URL } = config();
  return locale === "de"
    ? {
        kind: "admin_invitation",
        subject: `Zugang zur Verwaltung von ${APP_NAME}`,
        paragraphs: ["Hallo,", `du kannst jetzt ${APP_NAME} verwalten.`],
        action: { label: "Verwaltung öffnen", url: ADMIN_URL },
        note: "Beim ersten Mal meldest du dich mit einem Code per E-Mail an und richtest dann einen Passkey ein.",
      }
    : {
        kind: "admin_invitation",
        subject: `Access to the administration of ${APP_NAME}`,
        paragraphs: ["Hello,", `you can now manage ${APP_NAME}.`],
        action: { label: "Open the admin app", url: ADMIN_URL },
        note: "The first time, you sign in with a code by email and then set up a passkey.",
      };
}

/** Sent right away from the admin app's integrations, not through the queue. */
export function testEmail(locale: Locale): EmailContent {
  const { APP_NAME } = config();
  return locale === "de"
    ? {
        subject: `Test-E-Mail von ${APP_NAME}`,
        paragraphs: ["Hallo,", `mit diesen Einstellungen kann ${APP_NAME} E-Mails verschicken.`],
      }
    : {
        subject: `Test email from ${APP_NAME}`,
        paragraphs: ["Hello,", `${APP_NAME} can send emails with these settings.`],
      };
}
