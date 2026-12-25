import { addOrganization, addPerson } from "../support/database";
import { signIn } from "../support/sign-in";
import { expect, test } from "../support/test";

test("a member starts an experiment, checks in and finishes it", async ({ page }) => {
  const organization = await addOrganization();
  const member = await addPerson({ name: "Mika Beispiel", organizationId: organization.id });
  await signIn(page, member);

  await page.goto("/experiments");
  await page.getByRole("link", { name: "KI-Regeln auf einer Seite" }).first().click();
  await expect(page.getByRole("heading", { name: "KI-Regeln auf einer Seite", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Experiment starten" }).click();
  const start = page.getByRole("dialog");
  await start.getByLabel("Wer kümmert sich darum?").selectOption({ label: "Mika Beispiel" });
  await start.getByRole("radio", { name: "Jede Woche" }).check();
  await start.getByLabel("Was wollt ihr erreichen?").fill("Alle kennen die Regeln.");
  await start.getByRole("button", { name: "Experiment starten" }).click();

  // The page of the running experiment.
  await expect(page.getByText("Alle kennen die Regeln.")).toBeVisible();
  await page.getByRole("checkbox").first().click();
  await expect(page.getByText(/^1 von \d+ erledigt$/)).toBeVisible();
  await page.getByRole("radio", { name: "Läuft gut" }).check();
  await page.getByLabel("Notiz").fill("Der erste Entwurf steht.");
  await page.getByRole("button", { name: "Zwischenstand speichern" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Läuft gut" })).toContainText(
    "Der erste Entwurf steht.",
  );

  await page.getByRole("button", { name: "Experiment abschließen" }).click();
  const finish = page.getByRole("dialog");
  await finish.getByRole("radio", { name: "Hat funktioniert" }).check();
  await finish.getByLabel("Was habt ihr gelernt?").fill("Kurz ist besser.");
  await finish.getByRole("button", { name: "Abschließen" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Hat funktioniert");
  await expect(page.getByText("Kurz ist besser.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Zwischenstand speichern" })).toBeHidden();
});
