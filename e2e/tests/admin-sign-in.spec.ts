import { addOrganization, addPerson } from "../support/database";
import { ADMIN_URL, APP_URL } from "../support/env";
import { clearEmails, newestCode } from "../support/mailpit";
import { addPasskeyDevice, signIn } from "../support/sign-in";
import { expect, test } from "../support/test";

test("an admin creates a passkey, comes into the admin app and back in with the passkey", async ({
  page,
}) => {
  const admin = await addPerson({ name: "Robin Muster", adminRole: "admin" });
  await clearEmails(admin.email);
  await addPasskeyDevice(page);

  await page.goto(`${ADMIN_URL}/organizations`);
  await expect(page).toHaveURL((url) => url.origin === APP_URL && url.pathname === "/sign-in");
  await page.getByLabel("E-Mail-Adresse").fill(admin.email);
  await page.getByRole("button", { name: "Code senden" }).click();
  await page.getByLabel("Sechsstelliger Code").fill(await newestCode(admin.email));
  let handovers = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/admin-handoff")) handovers += 1;
  });
  await page.getByRole("button", { name: "Passkey anlegen und weiter" }).click();

  // Back in the admin app, on the page that was asked for.
  await expect(page).toHaveURL(`${ADMIN_URL}/organizations`);
  await expect(page.getByRole("heading", { name: "Organisationen", level: 1 })).toBeVisible();
  // A second one would break off the first.
  expect(handovers).toBe(1);

  // The two apps have sessions of their own: sign out of both.
  await page.getByRole("button", { name: /Robin Muster/ }).click();
  await page.getByRole("menuitem", { name: "Abmelden" }).click();
  await expect(page.getByRole("heading", { name: "Du bist abgemeldet" })).toBeVisible();
  await page.context().clearCookies({ domain: "localhost" });

  await page.getByRole("button", { name: "Neu anmelden" }).click();
  await expect(page).toHaveURL((url) => url.origin === APP_URL && url.pathname === "/sign-in");
  await page.getByRole("button", { name: "Mit Passkey anmelden" }).click();
  await expect(page).toHaveURL(`${ADMIN_URL}/`);
  await expect(page.getByRole("navigation").getByRole("link", { name: "Posteingang" })).toBeVisible();
  // Admins and the log are for superadmins.
  await expect(page.getByRole("link", { name: "Protokoll" })).toBeHidden();
});

test("a member has no way into the admin app", async ({ page }) => {
  const organization = await addOrganization();
  const member = await addPerson({ name: "Mika Beispiel", organizationId: organization.id });
  await signIn(page, member);
  await page.goto(ADMIN_URL);
  await expect(page.getByRole("heading", { name: "Kein Zugang zur Verwaltung" })).toBeVisible();
  await page.getByRole("link", { name: "Zur Übersicht" }).click();
  await expect(page).toHaveURL(`${APP_URL}/`);
});
