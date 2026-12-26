import nodemailer from "nodemailer";
import { expect, it, vi } from "vitest";
import { getDb } from "../db/client";
import { emails } from "../db/schema";
import { setTransportForTests } from "../email/deliver";
import { resetDatabase } from "../test/helpers";
import { startWorker, type Stop } from "./index";

it("delivers queued mail and shuts down with a single database connection", async () => {
  vi.stubEnv("DATABASE_POOL_SIZE", "1");
  const transport = nodemailer.createTransport({ jsonTransport: true });
  const send = vi.spyOn(transport, "sendMail");
  setTransportForTests(transport);
  let stop: Stop | undefined;
  try {
    await resetDatabase();
    await getDb().insert(emails).values({
      kind: "invitation",
      recipient: "person@example.org",
      subject: "Invitation",
      text: "Welcome",
      html: "<p>Welcome</p>",
    });

    stop = startWorker();
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce(), { timeout: 3_000 });
    expect(await getDb().select().from(emails)).toMatchObject([{ status: "sent", attempts: 1 }]);
  } finally {
    await stop?.();
    vi.unstubAllEnvs();
    setTransportForTests(undefined);
  }
});
