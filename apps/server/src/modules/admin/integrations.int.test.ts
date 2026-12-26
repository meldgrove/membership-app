import { once } from "node:events";
import { createServer, type AddressInfo, type Server } from "node:net";
import { createInterface } from "node:readline";
import { afterEach, beforeEach, expect, it } from "vitest";
import { LOG_ACTIONS } from "@membership/shared/log-actions";
import { getDb } from "../../db/client";
import { auditLog, settings } from "../../db/schema";
import { deliverDue } from "../../email/deliver";
import { sendEmail } from "../../email/enqueue";
import { signInCodeEmail } from "../../email/messages";
import { admin, resetDatabase } from "../../test/helpers";
import { signIn } from "./test-data";

const PASSWORD = "right password";
let cookie: string;
let relay: Server;
/** What the mail server was told, one entry per accepted email. */
let received: { from: string; to: string }[];
let signIns: string[];

/** A mail server that only accepts PASSWORD, and no sender at "refused.example.org". */
function startRelay() {
  return createServer((socket) => {
    let from = "";
    let to = "";
    let inData = false;
    const say = (line: string) => socket.write(`${line}\r\n`);
    socket.on("error", () => undefined);
    say("220 localhost ESMTP");
    // The app hangs up when a sign-in fails: that must not end the test.
    const lines = createInterface({ input: socket }).on("error", () => undefined);
    lines.on("line", (line) => {
      if (inData) {
        if (line !== ".") return;
        inData = false;
        received.push({ from, to });
        return say("250 accepted");
      }
      if (line.startsWith("EHLO")) return say("250-localhost\r\n250 AUTH PLAIN");
      if (line.startsWith("AUTH PLAIN")) {
        const [, , password = ""] = Buffer.from(line.split(" ")[2]!, "base64").toString().split("\0");
        signIns.push(password);
        return say(password === PASSWORD ? "235 welcome" : "535 wrong password");
      }
      if (line.startsWith("MAIL FROM")) {
        from = /<(.*?)>/.exec(line)![1]!;
        return say(from.endsWith("@refused.example.org") ? "550 not your address" : "250 ok");
      }
      if (line.startsWith("RCPT TO")) to = /<(.*?)>/.exec(line)![1]!;
      if (line === "DATA") {
        inData = true;
        return say("354 go on");
      }
      return say("250 ok");
    });
  });
}

const input = (changes: object = {}) => ({
  host: "127.0.0.1",
  port: (relay.address() as AddressInfo).port,
  security: "starttls",
  user: "community",
  password: PASSWORD,
  fromName: "Our community",
  fromEmail: "hello@example.org",
  ...changes,
});
const api = (method: string, body?: unknown, path = "", as = cookie) =>
  admin(method, `/api/v1/integrations/email${path}`, { cookie: as, body });
const stored = () => getDb().select().from(settings);

beforeEach(async () => {
  await resetDatabase();
  ({ cookie } = await signIn());
  received = [];
  signIns = [];
  relay = startRelay().listen(0, "127.0.0.1");
  await once(relay, "listening");
});
afterEach(() => {
  relay.close();
});

it("shows the server's settings until others are saved, and only to superadmins", async () => {
  expect((await api("GET")).body).toEqual({
    active: "server",
    server: {
      host: "localhost",
      port: 1055,
      security: "starttls",
      fromName: "Community",
      fromEmail: "community@example.org",
    },
    app: null,
  });
  const { cookie: plain } = await signIn("admin");
  for (const [method, path] of [
    ["GET", ""],
    ["PUT", ""],
    ["DELETE", ""],
    ["POST", "/test"],
  ] as const)
    expect((await api(method, method === "PUT" ? input() : undefined, path, plain)).status).toBe(403);
  expect(received).toEqual([]);
});

it("tests, saves and uses new settings without ever showing the password", async () => {
  const saved = await api("PUT", input());
  expect(saved.status).toBe(200);
  const { password: _password, ...shown } = input();
  expect(saved.body).toMatchObject({ active: "app", app: { ...shown, hasPassword: true } });
  expect(received).toEqual([{ from: "hello@example.org", to: expect.stringContaining("@example.org") }]);

  // The queue, and the button, use them from now on.
  const person = { id: null, email: "person@example.org", locale: "en" } as const;
  await sendEmail(getDb(), person, signInCodeEmail("en", "123456"));
  expect(await deliverDue()).toBe(1);
  expect(received[1]).toEqual({ from: "hello@example.org", to: person.email });
  expect((await api("POST", undefined, "/test")).body).toEqual({ ok: true });
  expect(received).toHaveLength(3);

  const log = await getDb().select().from(auditLog);
  expect(log).toMatchObject([
    { category: "security", action: "settings.email_updated", subject: "127.0.0.1, hello@example.org" },
  ]);
  expect(LOG_ACTIONS).toContain(log[0]!.action);
  expect(JSON.stringify([saved.body, (await api("GET")).body, log, await stored()])).not.toContain(PASSWORD);
});

it("saves nothing that does not work, and says why", async () => {
  const wrong = [
    [{ password: "wrong" }, "mail_auth"],
    [{ fromEmail: "hello@refused.example.org" }, "mail_refused"],
    [{ security: "tls" }, "mail_tls"],
    [{ port: 1 }, "mail_connection"],
    [{ password: "" }, "password_needed"],
    [{ host: "mail.example.org/x" }, "validation_error"],
  ] as const;
  for (const [changes, code] of wrong) {
    const { status, body } = await api("PUT", input(changes));
    expect([status, body.error.code]).toEqual([422, code]);
  }
  expect(received).toEqual([]);
  expect(await stored()).toEqual([]);
  expect((await api("GET")).body.active).toBe("server");
});

it("keeps the saved password for the same mail server and user only", async () => {
  await api("PUT", input());
  expect((await api("PUT", input({ password: "", fromName: "New" }))).body.app.fromName).toBe("New");
  expect(signIns).toEqual([PASSWORD, PASSWORD]);
  for (const changes of [{ host: "localhost" }, { port: 1 }, { security: "tls" }, { user: "other" }])
    expect((await api("PUT", input({ ...changes, password: "" }))).body.error.code).toBe("password_needed");
  expect(signIns).toHaveLength(2);
});

it("goes back to the server's settings", async () => {
  await api("PUT", input());
  expect((await api("DELETE")).body).toMatchObject({ active: "server", app: null });
  expect(received).toHaveLength(1);
  expect(await stored()).toEqual([]);
  const actions = (await getDb().select().from(auditLog)).map((row) => row.action);
  expect(actions).toEqual(["settings.email_updated", "settings.email_reset"]);
});

it("falls back to the server's settings when the password cannot be read any more", async () => {
  await api("PUT", input());
  const [row] = await stored();
  await getDb()
    .update(settings)
    .set({ value: { ...row!.value, password: "AAAA" } });
  expect((await api("GET")).body).toMatchObject({ active: "server", app: { hasPassword: false } });
  expect((await api("POST", undefined, "/test")).status).toBe(200);
  expect(received).toHaveLength(1);
  expect((await api("PUT", input({ password: "" }))).body.error.code).toBe("password_needed");
  expect((await api("PUT", input())).body.active).toBe("app");
});
