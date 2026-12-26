import { expect, type Page } from "@playwright/test";
import { addAdminSession, type TestPerson } from "./database";
import { ADMIN_URL, APP_URL } from "./env";
import { clearEmails, newestCode } from "./mailpit";

/** Signs in to the membership app with a code, without the sign-in page. */
export async function signIn(page: Page, person: Pick<TestPerson, "email">) {
  const { email } = person;
  const post = async (path: string, data: object) => {
    const response = await page.request.post(`${APP_URL}/api/auth${path}`, {
      data,
      headers: { origin: APP_URL },
    });
    expect(response.ok(), `${path}: ${response.status()} ${await response.text()}`).toBe(true);
  };
  await clearEmails(email);
  await post("/email-otp/send-verification-otp", { email, type: "sign-in" });
  await post("/sign-in/email-otp", { email, otp: await newestCode(email) });
}

/** Opens the admin app for an admin; tests/admin-sign-in.spec.ts covers the real way in. */
export async function signInAdmin(page: Page, admin: TestPerson) {
  await page
    .context()
    .addCookies([{ name: "membership_admin_session", value: await addAdminSession(admin), url: ADMIN_URL }]);
}

/**
 * A passkey device that belongs to this page and always agrees. It would agree
 * to the suggestions in the email field too, before a test can press the
 * button, so the page is told that the browser has none. Returns a function
 * that takes the device away, passkeys included.
 */
export async function addPasskeyDevice(page: Page) {
  await page.addInitScript(() => {
    PublicKeyCredential.isConditionalMediationAvailable = () => Promise.resolve(false);
  });
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("WebAuthn.enable");
  const { authenticatorId } = await devtools.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return () => devtools.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
}
