import type { Locale } from "@membership/shared/dimensions";
import { config } from "../config";

export type EmailContent = {
  subject: string;
  /** Plain texts, one per paragraph. */
  paragraphs: string[];
  /** A sign-in code, shown large. */
  code?: string;
  action?: { label: string; url: string };
  /** A small line at the end. */
  note?: string;
};

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`).replace(/\n/g, "<br>");

const FOOTER: Record<Locale, (name: string) => string> = {
  de: (name) => `Diese E-Mail kommt von ${name}.`,
  en: (name) => `This email comes from ${name}.`,
};

/** The one layout of every email: text and simple HTML that needs no images. */
export function renderEmail(content: EmailContent, locale: Locale) {
  const { APP_NAME, APP_URL } = config();
  const footer = `${FOOTER[locale](APP_NAME)}`;
  const text = [
    ...content.paragraphs,
    ...(content.code ? [content.code] : []),
    ...(content.action ? [`${content.action.label}:\n${content.action.url}`] : []),
    ...(content.note ? [content.note] : []),
    `--\n${footer}\n${APP_URL}`,
  ].join("\n\n");
  const p = (inner: string, style = "") => `<p style="margin:0 0 16px;${style}">${inner}</p>`;
  const html = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(content.subject)}</title></head>
<body style="margin:0;padding:24px;background:#f5f5f5;color:#0a0a0a;font:16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif">
<div style="max-width:520px;margin:0 auto;padding:32px;background:#fff;border:1px solid #e5e5e5;border-radius:12px">
${content.paragraphs.map((paragraph) => p(escape(paragraph))).join("\n")}
${content.code ? p(escape(content.code), "font:600 32px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:6px") : ""}
${content.action ? p(`<a href="${escape(content.action.url)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#171717;color:#fafafa;text-decoration:none">${escape(content.action.label)}</a>`) : ""}
${content.note ? p(escape(content.note), "color:#696969;font-size:14px") : ""}
<p style="margin:24px 0 0;color:#696969;font-size:13px">${escape(footer)} <a href="${APP_URL}" style="color:#696969">${escape(new URL(APP_URL).host)}</a></p>
</div></body></html>`;
  return { subject: content.subject, text, html };
}
