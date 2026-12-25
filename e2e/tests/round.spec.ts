import { readFile } from "node:fs/promises";
import { addOpenRound, addOrganization, addPerson } from "../support/database";
import { signIn } from "../support/sign-in";
import { expect, test } from "../support/test";

test("a member answers the questionnaire, stops in between and sends the answers", async ({ page }) => {
  const organization = await addOrganization();
  const member = await addPerson({ name: "Mika Beispiel", organizationId: organization.id });
  await addPerson({ name: "Lena Beispiel", organizationId: organization.id, role: "lead" });
  const statements = await addOpenRound(organization.id);
  await signIn(page, member);

  const radios = page.getByRole("group").getByRole("radio", { name: "4, trifft eher zu" });
  const answerPage = async () => {
    await expect(radios.first()).toBeVisible();
    const count = await radios.count();
    for (let index = 0; index < count; index += 1) await radios.nth(index).check();
    return count;
  };

  await page.goto("/check");
  await page.getByRole("link", { name: "KI-Check ausfüllen" }).click();
  await expect(page.getByRole("heading", { name: "Niemand sieht deine Antworten" })).toBeVisible();
  await page.getByRole("button", { name: "Los geht’s" }).click();
  await expect(page.getByRole("heading", { name: "Ausrichtung" })).toBeVisible();
  let answered = await answerPage();
  await page.getByRole("radio", { name: "Weiß nicht" }).first().check();
  await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("radio", { name: "Weiß nicht" }).first()).toBeChecked();
  await expect(radios.nth(1)).toBeChecked();
  await page.goto("/check");
  await page.getByRole("link", { name: "Weiter ausfüllen" }).click();
  // It goes on with the first area that has something missing.
  for (const area of ["Umsetzung", "Governance", "Menschen", "Ressourcen", "Anpassung", "Resilienz"]) {
    await expect(page.getByRole("heading", { name: area, exact: true })).toBeVisible();
    answered += await answerPage();
    await page.getByRole("button", { name: /^Weiter/ }).click();
  }
  expect(answered).toBe(statements.length);

  await expect(page.getByRole("heading", { name: "Alles beantwortet" })).toBeVisible();
  await page.getByRole("button", { name: "Antworten abschicken" }).click();
  await expect(page.getByText("Danke, deine Antworten sind da!")).toBeVisible();

  // No results while the round is open.
  await page.goto("/results");
  await expect(page.getByText("Noch keine Ergebnisse")).toBeVisible();
});

test("a lead closes the round and gets results and a report", async ({ page }) => {
  const organization = await addOrganization();
  const person = (name: string) => addPerson({ name, organizationId: organization.id });
  const lead = await addPerson({ name: "Lena Beispiel", organizationId: organization.id, role: "lead" });
  await person("Hat noch nicht geantwortet");
  await addOpenRound(organization.id, [
    { person: await person("Eins"), value: 2 },
    { person: await person("Zwei"), value: 3 },
    { person: await person("Drei"), value: 5 },
  ]);
  await signIn(page, lead);

  await page.goto("/check");
  await expect(page.getByText("3 von 5 Personen haben geantwortet")).toBeVisible();
  await page.getByRole("button", { name: "Runde jetzt beenden" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("2 Personen haben noch nicht geantwortet.");
  await dialog.getByRole("button", { name: "Runde jetzt beenden" }).click();
  await expect(page.getByText("Gerade läuft keine Runde")).toBeVisible();

  await page.goto("/results");
  await expect(page.getByText("3 von 5 Personen haben geantwortet.")).toBeVisible();
  const areas = page.getByRole("table").filter({ hasText: "Governance" });
  await expect(areas.first()).toContainText("3,3");

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Bericht als PDF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  expect((await readFile(await file.path())).subarray(0, 5).toString()).toBe("%PDF-");

  await page.getByRole("link", { name: "Governance" }).first().click();
  await expect(page.getByRole("heading", { name: "Aussagen" })).toBeVisible();
  await expect(page.getByRole("img", { name: /So haben 3 Personen geantwortet/ }).first()).toBeVisible();
});
