import { addOrganization, addPerson } from "../support/database";
import { signIn } from "../support/sign-in";
import { expect, test } from "../support/test";

test("a lead removes someone", async ({ page }) => {
  const organization = await addOrganization();
  const lead = await addPerson({ name: "Lena Beispiel", organizationId: organization.id, role: "lead" });
  for (const name of ["Mika Beispiel", "Noor Abendrot"])
    await addPerson({ name, organizationId: organization.id });
  await signIn(page, lead);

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
});
