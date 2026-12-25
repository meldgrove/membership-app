import { addPerson } from "../support/database";
import { ADMIN_URL } from "../support/env";
import { newestCode, newestEmail } from "../support/mailpit";
import { signInAdmin } from "../support/sign-in";
import { expect, test } from "../support/test";

test("an admin creates an organization, and its lead joins from the invitation", async ({
  page,
  browser,
}) => {
  const admin = await addPerson({ name: "Robin Muster", adminRole: "admin" });
  const id = admin.id.slice(0, 8);
  const [name, email] = [`Neue Organisation ${id}`, `lead-${id}@example.org`];
  await signInAdmin(page, admin);

  await page.goto(`${ADMIN_URL}/organizations`);
  await page.getByRole("button", { name: "Organisation anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").first().fill(name);
  await dialog.getByLabel("Plätze").fill("3");
  await dialog.getByRole("group", { name: "Leitung" }).getByLabel("Name").fill("Lena Beispiel");
  await dialog.getByLabel("E-Mail-Adresse").fill(email);
  await dialog.getByRole("button", { name: "Anlegen und einladen" }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  const lead = page.getByRole("row").filter({ hasText: "Lena Beispiel" });
  await expect(lead).toContainText("Eingeladen");

  const invitation = await newestEmail(email, /^Einladung/);
  expect(invitation.Text).toContain(name);
  const link = /https?:\/\/\S+\/sign-in\S*/.exec(invitation.Text)![0];
  const context = await browser.newContext();
  const leadPage = await context.newPage();
  await leadPage.goto(link);
  await expect(leadPage.getByLabel("E-Mail-Adresse")).toHaveValue(email);
  await leadPage.getByRole("button", { name: "Code senden" }).click();
  await leadPage.getByLabel("Sechsstelliger Code").fill(await newestCode(email));
  await expect(leadPage.getByRole("heading", { level: 1 })).toContainText("Lena");
  await context.close();

  await page.reload();
  await expect(lead).not.toContainText("Eingeladen");
});
