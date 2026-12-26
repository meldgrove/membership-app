import { expect } from "@playwright/test";
import { MAILPIT_API_URL } from "./env";

type Mail = { Subject: string; Text: string };

const search = (address: string) =>
  `${MAILPIT_API_URL}/search?${new URLSearchParams({ query: `to:"${address}"`, limit: "1" })}`;

/** Forgets the emails to an address, so that the next one found is a new one. */
export async function clearEmails(address: string) {
  await fetch(search(address), { method: "DELETE" });
}

/** The newest email to an address, optionally with a certain subject. Waits for the worker to send it. */
export async function newestEmail(address: string, subject: RegExp = /./): Promise<Mail> {
  let mail: Mail | undefined;
  await expect(async () => {
    const found = (await (await fetch(search(address))).json()) as { messages: { ID: string }[] };
    expect(found.messages, `an email to ${address}`).not.toHaveLength(0);
    mail = (await (await fetch(`${MAILPIT_API_URL}/message/${found.messages[0]!.ID}`)).json()) as Mail;
    expect(mail.Subject).toMatch(subject);
  }).toPass({ timeout: 15_000, intervals: [100, 200, 500] });
  return mail!;
}

export async function newestCode(address: string): Promise<string> {
  const mail = await newestEmail(address, /Anmeldecode|Bestätigungscode|sign-in code|confirmation code/);
  return /^\d{6}$/m.exec(mail.Text)![0];
}
