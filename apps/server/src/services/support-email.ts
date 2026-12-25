import type { Locale } from "@membership/shared/dimensions";
import { config } from "../config";
import type { EmailContent } from "../email/render";

export function supportReplyEmail(
  locale: Locale,
  reply: { threadId: string; subject: string; author: string; body: string },
): EmailContent & { kind: string } {
  const { APP_NAME, APP_URL } = config();
  const url = `${APP_URL}/support/${reply.threadId}`;
  return locale === "de"
    ? {
        kind: "support_reply",
        subject: `Antwort auf „${reply.subject}“`,
        paragraphs: [`${reply.author} von ${APP_NAME} hat dir geantwortet:`, reply.body],
        action: { label: "Nachricht öffnen", url },
        note: "Antworte bitte in der App. Antworten auf diese E-Mail liest niemand.",
      }
    : {
        kind: "support_reply",
        subject: `Reply to “${reply.subject}”`,
        paragraphs: [`${reply.author} from ${APP_NAME} replied to you:`, reply.body],
        action: { label: "Open the message", url },
        note: "Please reply in the app. Nobody reads replies to this email.",
      };
}
