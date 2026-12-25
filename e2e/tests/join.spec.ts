import { addOrganization, addPerson } from "../support/database";
import { clearEmails, newestCode } from "../support/mailpit";
import { expect, test } from "../support/test";

test("an invited lead signs in with a code, gives a name and sees the start page", async ({ page }) => {
  const organization = await addOrganization();
  const lead = await addPerson({
    name: "",
    organizationId: organization.id,
    role: "lead",
    joined: false,
  });
  await clearEmails(lead.email);

  await page.goto("/team");
  await page.getByLabel("E-Mail-Adresse").fill(lead.email);
  await page.getByRole("button", { name: "Code senden" }).click();
  await expect(page.getByRole("heading", { name: "Code eingeben" })).toBeVisible();

  const code = await newestCode(lead.email);
  await page.getByLabel("Sechsstelliger Code").fill(code === "000000" ? "111111" : "000000");
  await expect(page.getByText("Dieser Code stimmt nicht oder ist abgelaufen.")).toBeVisible();
  await page.getByLabel("Sechsstelliger Code").fill(code);

  await expect(page.getByText(`Du gehörst jetzt zum Team von ${organization.name}.`)).toBeVisible();
  await page.getByLabel("Dein Name").fill("Kim Beispiel");
  await page.getByRole("button", { name: "Los geht’s" }).click();
  // Signing in leads to the page that was asked for.
  await expect(page.getByRole("heading", { name: "Team", level: 1 })).toBeVisible();

  await page.getByRole("link", { name: "Übersicht" }).click();
  await expect(page.getByRole("heading", { name: "Hallo Kim", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Team einladen" })).toBeVisible();
});
