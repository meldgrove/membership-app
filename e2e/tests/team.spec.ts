import { addOrganization, addPerson } from "../support/database";
import { signIn } from "../support/sign-in";
import { expect, test } from "../support/test";

test("a lead removes someone, and needs three people to start a round", async ({ page }) => {
  const organization = await addOrganization();
  const lead = await addPerson({ name: "Lena Beispiel", organizationId: organization.id, role: "lead" });
  for (const name of ["Mika Beispiel", "Noor Abendrot"])
    await addPerson({ name, organizationId: organization.id });
  await signIn(page, lead);

  await page.goto("/check");
  await expect(page.getByRole("button", { name: "Runde starten" })).toBeVisible();

  await page.goto("/team");
  await page.getByRole("button", { name: /Mika Beispiel/ }).click();
  await page.getByRole("menuitem", { name: "Entfernen" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Abbrechen" }).click();
  // The page can still be used after the dialog that a menu opened.
  await page.getByRole("button", { name: /Mika Beispiel/ }).click();
  await page.getByRole("menuitem", { name: "Entfernen" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Person entfernen" }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect(page.getByText("Mika Beispiel")).toBeHidden();

  await page.getByRole("link", { name: "KI-Check" }).click();
  await expect(page.getByText("Dafür braucht ihr mindestens drei Personen.")).toBeVisible();
  await page.getByRole("link", { name: "Team einladen" }).click();
  await expect(page.getByRole("heading", { name: "Team" }).first()).toBeVisible();
});
