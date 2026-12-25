import type { InboxItem, InboxType } from "@membership/shared/api/admin";
import type { Locale } from "@membership/shared/dimensions";
import { createFormatter } from "@membership/client/format";
import { defineMessages, translate } from "@membership/client/i18n";

export const inboxTypeMessages = defineMessages<Record<InboxType, string>>({
  de: {
    message: "Nachricht",
    invitation_unanswered: "Offene Einladung",
    low_participation: "Wenig Beteiligung",
    experiment_stuck: "Experiment stockt",
    membership_ending: "Mitgliedschaft endet",
    email_failed: "E-Mail nicht zugestellt",
  },
  en: {
    message: "Message",
    invitation_unanswered: "Open invitation",
    low_participation: "Low participation",
    experiment_stuck: "Experiment stuck",
    membership_ending: "Membership ending",
    email_failed: "Email not delivered",
  },
});

const sentences = defineMessages({
  de: {
    someone: "Jemand",
    message: "{person} aus {organization} schreibt: „{subject}“",
    messageAlone: "{person} schreibt: „{subject}“",
    messageTodo: "Lies die Nachricht und antworte.",
    invitation: "{organization}: {person} hat die Einladung seit {count} Tagen nicht angenommen.",
    invitation_one: "{organization}: {person} hat die Einladung seit gestern nicht angenommen.",
    invitationTodo: "Schicke sie noch einmal, oder frage bei der Leitung nach.",
    participation:
      "{organization}: Runde {number} endet am {date}, und erst {respondents} von {invited} haben geantwortet.",
    participationNone: "{organization}: Runde {number} endet am {date}, und noch hat niemand geantwortet.",
    participationTodo: "Bitte die Leitung, das Team zu erinnern.",
    stuck: "{organization}: Das Experiment „{title}“ kommt nicht voran.",
    stuckTodo: "Frage {person}, was hilft.",
    stuckTodoNobody: "Frage die Leitung, was hilft.",
    overdue: "{organization}: Beim Experiment „{title}“ ist ein Check-in lange überfällig.",
    overdueTodo: "Frage {person}, ob es noch läuft.",
    overdueTodoNobody: "Das Experiment hat niemanden mehr, der es betreut. Frage die Leitung.",
    ending: "{organization}: Die Mitgliedschaft endet am {date}.",
    endingTodo: "Kläre, ob sie weitergeht, und trage das neue Ende ein.",
    email: "Die E-Mail „{kind}“ an {recipient} kam nicht an.",
    emailTodo: "Prüfe die Adresse und versuche es noch einmal.",
    kind_sign_in_code: "Anmelde-Code",
    kind_invitation: "Einladung",
    kind_admin_invitation: "Einladung zum Admin-Bereich",
    kind_round_opened: "Neue Runde",
    kind_round_reminder: "Erinnerung an die Runde",
    kind_results_ready: "Ergebnisse sind da",
    kind_check_in: "Erinnerung an den Check-in",
    kind_support_reply: "Antwort auf eine Nachricht",
  },
  en: {
    someone: "Someone",
    message: "{person} from {organization} writes: “{subject}”",
    messageAlone: "{person} writes: “{subject}”",
    messageTodo: "Read the message and reply.",
    invitation: "{organization}: {person} was invited {count} days ago and has not joined yet.",
    invitation_one: "{organization}: {person} was invited yesterday and has not joined yet.",
    invitationTodo: "Send the invitation again, or ask the lead.",
    participation:
      "{organization}: round {number} ends on {date}, and only {respondents} of {invited} have answered.",
    participationNone: "{organization}: round {number} ends on {date}, and nobody has answered yet.",
    participationTodo: "Ask the lead to remind the team.",
    stuck: "{organization}: the experiment “{title}” is stuck.",
    stuckTodo: "Ask {person} what would help.",
    stuckTodoNobody: "Ask the lead what would help.",
    overdue: "{organization}: a check-in for the experiment “{title}” is long overdue.",
    overdueTodo: "Ask {person} whether it is still running.",
    overdueTodoNobody: "Nobody looks after this experiment any more. Ask the lead.",
    ending: "{organization}: the membership ends on {date}.",
    endingTodo: "Find out whether it continues, and enter the new end.",
    email: "The email “{kind}” to {recipient} did not arrive.",
    emailTodo: "Check the address and try again.",
    kind_sign_in_code: "Sign-in code",
    kind_invitation: "Invitation",
    kind_admin_invitation: "Invitation to the admin area",
    kind_round_opened: "New round",
    kind_round_reminder: "Reminder about the round",
    kind_results_ready: "Results are ready",
    kind_check_in: "Reminder about the check-in",
    kind_support_reply: "Reply to a message",
  },
});

export type InboxText = {
  /** What happened, in one sentence. */
  what: string;
  /** What to do about it. */
  todo: string;
  /** The beginning of a message, or the mail server's error. */
  detail?: string;
};

export function inboxText(
  item: Pick<InboxItem, "type" | "organization" | "person" | "data">,
  locale: Locale,
): InboxText {
  const t = translate(sentences, locale);
  const format = createFormatter(locale);
  const text = (key: string) => String(item.data[key] ?? "");
  const date = (key: string) => (text(key) ? format.date(text(key)) : "–");
  const person = item.person ? item.person.name || item.person.email : null;
  const organization = item.organization?.name ?? "–";

  switch (item.type) {
    case "message":
      return {
        what: t(item.organization ? "message" : "messageAlone", {
          person: person ?? t("someone"),
          organization,
          subject: text("subject"),
        }),
        todo: t("messageTodo"),
        detail: text("excerpt") || undefined,
      };
    case "invitation_unanswered":
      return {
        what: t("invitation", { organization, person: person ?? t("someone"), count: text("days") }),
        todo: t("invitationTodo"),
      };
    case "low_participation":
      return {
        what: t(Number(item.data.respondents) > 0 ? "participation" : "participationNone", {
          organization,
          number: text("number"),
          date: date("dueOn"),
          respondents: text("respondents"),
          invited: text("invited"),
        }),
        todo: t("participationTodo"),
      };
    case "experiment_stuck": {
      const reason = item.data.reason === "overdue" ? "overdue" : "stuck";
      return {
        what: t(reason, { organization, title: text(locale === "de" ? "titleDe" : "titleEn") }),
        todo: person ? t(`${reason}Todo`, { person }) : t(`${reason}TodoNobody`),
      };
    }
    case "membership_ending":
      return { what: t("ending", { organization, date: date("endsOn") }), todo: t("endingTodo") };
    case "email_failed": {
      const kind = `kind_${text("kind")}`;
      return {
        what: t("email", {
          kind: kind in sentences.de ? t(kind as keyof typeof sentences.de) : text("kind"),
          recipient: text("recipient"),
        }),
        todo: t("emailTodo"),
        detail: text("error") || undefined,
      };
    }
  }
}
