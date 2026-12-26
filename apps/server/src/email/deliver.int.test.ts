import { once } from "node:events";
import { createServer } from "node:net";
import { createInterface } from "node:readline";
import { eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { closeDb, getDb } from "../db/client";
import { emails } from "../db/schema";
import { resetDatabase } from "../test/helpers";
import { deliverDue } from "./deliver";
import { sendEmail } from "./enqueue";
import { appMailer, setTransportForTests, smtpUrl } from "./mailer";
import { signInCodeEmail } from "./messages";

const transport = nodemailer.createTransport({ jsonTransport: true });
const send = vi.spyOn(transport, "sendMail");
const person = { id: null, email: "person@example.org", locale: "en" } as const;
const code = signInCodeEmail("en", "123456");
const cleared = { subject: "", text: "", html: "" };

beforeEach(async () => {
  await resetDatabase();
  setTransportForTests(transport);
});

afterEach(() => {
  send.mockReset();
  setTransportForTests(undefined);
});

it.each(["SMTP_URL", "the admin app"])("refuses a production relay from %s without TLS", async (source) => {
  const commands: string[] = [];
  await using relay = createServer((socket) => {
    socket.write("220 localhost ESMTP\r\n");
    createInterface({ input: socket }).on("line", (line) => {
      const command = line.split(" ")[0]!;
      commands.push(command);
      socket.write(command === "EHLO" ? "250 localhost\r\n" : "502 unavailable\r\n");
    });
  });
  relay.listen(0, "127.0.0.1");
  await once(relay, "listening");
  const address = relay.address();
  if (!address || typeof address === "string") throw new Error("No SMTP test port");
  const SMTP_URL = `smtp://127.0.0.1:${address.port}`;
  const settings = {
    host: "127.0.0.1",
    port: address.port,
    security: "starttls",
    user: "community",
    password: "secret",
    fromName: "",
    fromEmail: "community@example.org",
  } as const;
  const client =
    source === "SMTP_URL"
      ? nodemailer.createTransport(smtpUrl({ NODE_ENV: "production", SMTP_URL }))
      : appMailer(settings, "production").transport;
  await expect(client.verify()).rejects.toMatchObject({ code: "ETLS" });
  expect(commands).toEqual(["EHLO", "STARTTLS"]);
});

it("skips a busy email and picks it up once after the other worker rolls back", async () => {
  await sendEmail(getDb(), person, code);
  await sendEmail(getDb(), { ...person, email: "other@example.org" }, code);
  await expect(
    getDb().transaction(async (tx) => {
      await tx.select().from(emails).where(eq(emails.recipient, person.email)).for("update");
      expect(await deliverDue()).toBe(1);
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: "other@example.org" }));
      throw new Error("worker stopped");
    }),
  ).rejects.toThrow("worker stopped");
  expect(await deliverDue()).toBe(1);
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ to: person.email }));
  expect(await deliverDue()).toBe(0);
  expect(send).toHaveBeenCalledTimes(2);
});

it("keeps a temporary failure across reconnects and clears the code after sending", async () => {
  await sendEmail(getDb(), person, code);
  send.mockRejectedValueOnce({ responseCode: 451, message: "try later" });
  expect(await deliverDue()).toBe(1);
  await closeDb();
  expect(await deliverDue()).toBe(0);
  expect(await getDb().select().from(emails)).toMatchObject([
    { status: "queued", attempts: 1, subject: code.subject, lastError: "try later" },
  ]);
  await getDb()
    .update(emails)
    .set({ nextAttemptAt: new Date(0) });
  expect(await deliverDue()).toBe(1);
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ subject: code.subject }));
  expect(await getDb().select().from(emails)).toMatchObject([
    { status: "sent", attempts: 2, lastError: null, sentAt: expect.any(Date), ...cleared },
  ]);
});

it("stops after four retries and clears the code", async () => {
  await sendEmail(getDb(), person, code);
  send.mockRejectedValue({ responseCode: 451, message: "try later" });
  for (const delay of [1, 5, 30, 120]) {
    const earliest = Date.now() + delay * 60_000;
    expect(await deliverDue()).toBe(1);
    const [row] = await getDb().select().from(emails);
    expect(row!.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(earliest);
    expect(row!.nextAttemptAt.getTime()).toBeLessThanOrEqual(Date.now() + delay * 60_000);
    await getDb()
      .update(emails)
      .set({ nextAttemptAt: new Date(0) });
  }
  expect(await deliverDue()).toBe(1);
  expect(await getDb().select().from(emails)).toMatchObject([{ status: "failed", attempts: 5, ...cleared }]);
});

it("schedules cleanup at code expiry when the retry would be later", async () => {
  const expiresAt = new Date(Date.now() + 30_000);
  await sendEmail(getDb(), person, { ...code, expiresAt });
  send.mockRejectedValueOnce({ responseCode: 451, message: "try later" });
  expect(await deliverDue()).toBe(1);
  expect(await getDb().select().from(emails)).toMatchObject([
    { status: "queued", attempts: 1, nextAttemptAt: expiresAt },
  ]);
});

it("never sends an expired code or retries a permanent rejection", async () => {
  await sendEmail(getDb(), person, { ...code, expiresAt: new Date(0) });
  await sendEmail(getDb(), person, code);
  send.mockRejectedValue({ responseCode: 550, message: "mailbox unavailable" });
  expect(await deliverDue()).toBe(2);
  expect(send).toHaveBeenCalledOnce();
  expect(await getDb().select().from(emails).orderBy(emails.attempts)).toMatchObject([
    { status: "failed", attempts: 0, ...cleared },
    { status: "failed", attempts: 1, lastError: "mailbox unavailable", ...cleared },
  ]);
});
