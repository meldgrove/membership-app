import type { Page } from "@playwright/test";
import { addLostPasskey, addOrganization, addPerson, type TestPerson } from "../support/database";
import { ADMIN_URL, APP_URL } from "../support/env";
import { clearEmails, newestCode } from "../support/mailpit";
import { addPasskeyDevice, signIn } from "../support/sign-in";
import { expect, test } from "../support/test";

const passkeys = (page: Page) =>
  page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /: Umbenennen$/ }) });

async function fillEmailedCode(page: Page, person: TestPerson) {
  await clearEmails(person.email);
  await page.getByRole("button", { name: "Code senden" }).click();
  await page.getByLabel("Sechsstelliger Code").fill(await newestCode(person.email));
}

async function nameNewPasskey(page: Page, name: string) {
  await page.getByLabel("Name des Passkeys").fill(name);
  await page.getByRole("dialog").getByRole("button", { name: "Passkey hinzufügen" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

test("a member adds, tests, renames and removes passkeys, and confirms each change", async ({ page }) => {
  const organization = await addOrganization();
  const member = await addPerson({ name: "Mika Beispiel", organizationId: organization.id });
  const removeDevice = await addPasskeyDevice(page);
  await signIn(page, member);
  await page.goto("/settings");

  // The first one: there is no passkey to confirm with.
  await page.getByRole("button", { name: "Passkey hinzufügen" }).click();
  await fillEmailedCode(page, member);
  await page.getByRole("button", { name: "Bestätigen", exact: true }).click();
  await nameNewPasskey(page, "Laptop");
  await expect(passkeys(page)).toHaveCount(1);
  await expect(page.getByText("1 von 10")).toBeVisible();
  // Members get in with a code by email; they need no backup codes.
  await expect(page.getByRole("heading", { name: "Backup-Codes" })).toBeHidden();

  await page.getByRole("button", { name: "Laptop: Testen" }).click();
  await expect(page.getByText("„Laptop“ funktioniert")).toBeVisible();

  // From now on the passkey confirms. The second one goes onto another device.
  await page.getByRole("button", { name: "Passkey hinzufügen" }).click();
  await page.getByRole("button", { name: "Mit Passkey bestätigen" }).click();
  await expect(page.getByLabel("Name des Passkeys")).toBeVisible();
  await removeDevice();
  await addPasskeyDevice(page);
  await nameNewPasskey(page, "Schlüsselbund");
  await expect(passkeys(page)).toHaveCount(2);

  await page.getByRole("button", { name: "Schlüsselbund: Umbenennen" }).click();
  await page.getByRole("button", { name: "Mit Passkey bestätigen" }).click();
  await page.getByLabel("Name des Passkeys").fill("Hardware-Schlüssel");
  await page.getByRole("dialog").getByRole("button", { name: "Umbenennen" }).click();
  await expect(passkeys(page).filter({ hasText: "Hardware-Schlüssel" })).toBeVisible();

  // The laptop is gone: remove its passkey, here with a code by email.
  await page.getByRole("button", { name: "Laptop: Entfernen" }).click();
  await page.getByRole("button", { name: "Kein Passkey zur Hand? Code per E-Mail verwenden" }).click();
  await fillEmailedCode(page, member);
  await page.getByRole("button", { name: "Bestätigen", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Entfernen" }).click();
  await expect(passkeys(page)).toHaveCount(1);
  await expect(passkeys(page)).toContainText("Hardware-Schlüssel");
});

test("an admin creates backup codes and uses one after losing the passkey", async ({ page }) => {
  const admin = await addPerson({ name: "Robin Muster", adminRole: "admin" });
  const removeDevice = await addPasskeyDevice(page);
  await signIn(page, admin);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Passkey hinzufügen" }).click();
  await fillEmailedCode(page, admin);
  await page.getByRole("button", { name: "Bestätigen", exact: true }).click();
  await nameNewPasskey(page, "Laptop");

  await expect(page.getByText("Du hast keine Backup-Codes")).toBeVisible();
  await page.getByRole("button", { name: "Backup-Codes erstellen" }).click();
  await page.getByRole("button", { name: "Mit Passkey bestätigen" }).click();
  const codes = page.getByRole("dialog").getByRole("listitem");
  await expect(codes).toHaveCount(10);
  const backupCode = await codes.first().innerText();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Als Datei speichern" }).click();
  expect((await download).suggestedFilename()).toBe("backup-codes.txt");
  await page.getByRole("button", { name: "Ich habe sie gespeichert" }).click();
  await expect(page.getByText("Du hast noch 10 unbenutzte Codes.")).toBeVisible();

  await removeDevice();
  await addPasskeyDevice(page);
  await page.getByRole("button", { name: "Laptop: Entfernen" }).click();
  await page.getByRole("button", { name: "Passkey verloren? Backup-Code verwenden" }).click();
  await fillEmailedCode(page, admin);
  await page.getByLabel("Backup-Code", { exact: true }).fill("falsch");
  await page.getByRole("button", { name: "Bestätigen", exact: true }).click();
  await expect(page.getByText("Dieser Backup-Code stimmt nicht")).toBeVisible();
  await page.getByLabel("Backup-Code", { exact: true }).fill(backupCode);
  await page.getByRole("button", { name: "Bestätigen", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Entfernen" }).click();
  await expect(page.getByText("Du hast noch keinen Passkey.")).toBeVisible();
});

test("an admin without their passkey gets back into the admin app with a backup code", async ({ page }) => {
  const admin = await addPerson({ name: "Robin Muster", adminRole: "admin" });
  const backupCode = await addLostPasskey(admin);
  await addPasskeyDevice(page);
  await signIn(page, admin);
  await page.goto(ADMIN_URL);
  await expect(page).toHaveURL((url) => url.origin === APP_URL && url.pathname === "/admin-sign-in");
  await page.getByRole("button", { name: "Passkey verloren? Backup-Code verwenden" }).click();
  await fillEmailedCode(page, admin);
  await page.getByLabel("Backup-Code", { exact: true }).fill(backupCode);
  await page.getByRole("button", { name: "Bestätigen", exact: true }).click();
  await page.getByRole("button", { name: "Passkey anlegen und weiter" }).click();
  await expect(page).toHaveURL(`${ADMIN_URL}/`);
  await expect(page.getByRole("navigation").getByRole("link", { name: "Posteingang" })).toBeVisible();
});
