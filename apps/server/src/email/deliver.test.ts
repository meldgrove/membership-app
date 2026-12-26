import { expect, it } from "vitest";
import { smtpUrl } from "./deliver";
import { signInCodeEmail } from "./messages";
import { renderEmail } from "./render";

it.each(["smtp://mail.example.org:587", "smtps://mail.example.org:465"])(
  "requires verified TLS for production mail via %s",
  (server) => {
    const url = new URL(
      smtpUrl({
        NODE_ENV: "production",
        SMTP_URL: `${server}?requireTLS=false&tls.rejectUnauthorized=false&pool=true`,
      }),
    );
    expect(`${url.protocol}//${url.host}`).toBe(server);
    expect(url.searchParams.get("requireTLS")).toBe("true");
    expect(url.searchParams.get("tls.rejectUnauthorized")).toBe("true");
    expect(url.searchParams.get("pool")).toBe("true");
  },
);

it.each(["development", "test"] as const)("keeps local mail working in %s", (NODE_ENV) => {
  const SMTP_URL = "smtp://localhost:1055";
  expect(smtpUrl({ NODE_ENV, SMTP_URL })).toBe(SMTP_URL);
});

it.each(["de", "en"] as const)("keeps the %s sign-in code in the body only", (locale) => {
  const mail = renderEmail(signInCodeEmail(locale, "012345"), locale);
  expect(mail.subject).not.toContain("012345");
  expect(mail.text).toContain("012345");
  expect(mail.html).toContain("012345");
});
