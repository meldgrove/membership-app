import { addPerson } from "../support/database";
import { ADMIN_URL } from "../support/env";
import { clearEmails, newestEmail } from "../support/mailpit";
import { signInAdmin } from "../support/sign-in";
import { expect, test } from "../support/test";

test("a superadmin sets how emails are sent and goes back again", async ({ page }) => {
  const admin = await addPerson({ name: "Toni Muster", adminRole: "superadmin" });
  await signInAdmin(page, admin);
  await page.goto(ADMIN_URL);
  await page.getByRole("link", { name: "Integrationen" }).click();
  await expect(page.getByText("Vom Server vorgegeben")).toBeVisible();

  // Nothing listens on this port: the dialog stays open and says so.
  await page.getByRole("button", { name: "Bearbeiten" }).click();
  await page.getByLabel("Port", { exact: true }).fill("1");
  await page.getByLabel("Name des Absenders").fill("Unsere Community");
  await page.getByRole("button", { name: "Testen und speichern" }).click();
  await expect(page.getByText("Der Mailserver ist nicht erreichbar.")).toBeVisible();

  await page.getByLabel("Port", { exact: true }).fill("1055");
  await page.getByRole("button", { name: "Testen und speichern" }).click();
  await expect(page.getByText("Unsere Community <community@example.org>")).toBeVisible();
  await newestEmail(admin.email, /Test-E-Mail/);

  await clearEmails(admin.email);
  await page.getByRole("button", { name: "Test-E-Mail senden" }).click();
  await newestEmail(admin.email, /Test-E-Mail/);

  await page.getByRole("button", { name: "Vorgabe des Servers verwenden" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Vorgabe des Servers verwenden" }).click();
  await expect(page.getByText("Vom Server vorgegeben")).toBeVisible();
});
