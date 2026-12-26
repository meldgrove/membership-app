import { eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { closeDb, getDb } from "../db/client";
import { emails } from "../db/schema";
import { resetDatabase } from "../test/helpers";
import { deliverDue, setTransportForTests } from "./deliver";
import { sendEmail } from "./enqueue";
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
