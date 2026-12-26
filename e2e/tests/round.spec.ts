import { readFile } from "node:fs/promises";
import { addOpenRound, addOrganization, addPerson } from "../support/database";
import { signIn } from "../support/sign-in";
import { expect, test } from "../support/test";

test("a person on their own starts a round, stops in between, sends the answers and gets results", async ({
  page,
}) => {
  const organization = await addOrganization();
  const lead = await addPerson({ name: "Lena Beispiel", organizationId: organization.id, role: "lead" });
  await signIn(page, lead);

  const radios = page.getByRole("group").getByRole("radio", { name: "4, trifft eher zu" });
  const answerPage = async () => {
    await expect(radios.first()).toBeVisible();
    const count = await radios.count();
    for (let index = 0; index < count; index += 1) await radios.nth(index).check();
  };

  await page.goto("/check");
  await page.getByRole("button", { name: "Runde starten" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Runde starten" }).click();
  await page.getByRole("link", { name: "KI-Check ausfüllen" }).click();
  await expect(page.getByRole("heading", { name: "Wer eure Antworten sieht" })).toBeVisible();
  // There is no team to answer with.
  await expect(page.getByText("Am besten beantwortet ihr das gemeinsam im Team.")).toBeHidden();
  await page.getByRole("button", { name: "Los geht’s" }).click();
  await expect(page.getByRole("heading", { name: "Ausrichtung" })).toBeVisible();
  await answerPage();
  await page.getByRole("radio", { name: "Weiß nicht" }).first().check();
  await page.getByRole("radio", { name: "Betrifft uns nicht" }).nth(1).check();
  await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("radio", { name: "Weiß nicht" }).first()).toBeChecked();
  await expect(page.getByRole("radio", { name: "Betrifft uns nicht" }).nth(1)).toBeChecked();
  await page.goto("/check");
  await page.getByRole("link", { name: "Weiter ausfüllen" }).click();
  // It goes on with the first area that has something missing.
  for (const area of ["Umsetzung", "Governance", "Menschen", "Ressourcen", "Anpassung", "Resilienz"]) {
    await expect(page.getByRole("heading", { name: area, exact: true })).toBeVisible();
    await answerPage();
    await page.getByRole("button", { name: /^Weiter/ }).click();
  }

  await expect(page.getByRole("heading", { name: "Alles beantwortet" })).toBeVisible();
  await page.getByRole("button", { name: "Antworten abschicken" }).click();
  await expect(page.getByText("Eure Ergebnisse sind da")).toBeVisible();

  await page.getByRole("link", { name: "Ergebnisse ansehen" }).click();
  const areas = page.getByRole("table").filter({ hasText: "Governance" });
  await expect(areas.first()).toContainText("4,0");

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Bericht als PDF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  expect((await readFile(await file.path())).subarray(0, 5).toString()).toBe("%PDF-");

  await page.getByRole("link", { name: "Ausrichtung" }).first().click();
  await expect(page.getByRole("heading", { name: "Aussagen" })).toBeVisible();
  await expect(page.getByText("Weiß nicht")).toBeVisible();
  await expect(page.getByText("Betrifft uns nicht")).toBeVisible();
});

test("a member sees the answers, and another lead goes on and sends them", async ({ page, browser }) => {
  const organization = await addOrganization();
  const lead = await addPerson({ name: "Lena Beispiel", organizationId: organization.id, role: "lead" });
  const member = await addPerson({ name: "Mika Beispiel", organizationId: organization.id });
  const statements = await addOpenRound(organization.id, 2);

  await signIn(page, member);
  await page.goto("/check");
  await expect(
    page.getByText(`${statements.length} von ${statements.length} Aussagen beantwortet`),
  ).toBeVisible();
  await page.getByRole("link", { name: "Antworten ansehen" }).click();
  await expect(page.getByRole("heading", { name: "Eure Antworten" })).toBeVisible();
  await expect(page.getByText("2, trifft eher nicht zu")).toHaveCount(statements.length);
  await expect(page.getByRole("radio")).toHaveCount(0);

  const context = await browser.newContext();
  const other = await context.newPage();
  await signIn(other, lead);
  await other.goto("/check");
  await other.getByRole("link", { name: "Weiter ausfüllen" }).click();
  await other.getByRole("button", { name: "Antworten abschicken" }).click();
  await expect(other.getByText("Eure Ergebnisse sind da")).toBeVisible();
  await context.close();

  await page.goto("/results");
  await expect(page.getByRole("table").filter({ hasText: "Governance" }).first()).toContainText("2,0");
});

test("a lead sees another lead’s later answer when returning to the open form", async ({ page, browser }) => {
  const { id: organizationId } = await addOrganization();
  const first = await addPerson({ name: "Lead A", organizationId, role: "lead" });
  const second = await addPerson({ name: "Lead B", organizationId, role: "lead" });
  await addOpenRound(organizationId);
  await signIn(page, first);
  await page.goto("/check");
  await page.getByRole("link", { name: "KI-Check ausfüllen" }).click();
  await page.getByRole("button", { name: "Los geht’s" }).click();
  await page.getByRole("radio", { name: "2, trifft eher nicht zu" }).first().check();
  await expect(page.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();

  const other = await browser.newPage();
  await signIn(other, second);
  await other.goto(page.url());
  await other.getByRole("radio", { name: "5, trifft voll zu" }).first().check();
  await expect(other.getByRole("status").filter({ hasText: "Gespeichert" })).toBeVisible();
  await other.close();

  // Return to the still-mounted questionnaire after the cached answers have gone stale.
  await page.clock.setFixedTime(Date.now() + 30_000);
  const refreshed = page.waitForResponse("**/questionnaire");
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await refreshed;
  await expect(page.getByRole("radio", { name: "5, trifft voll zu" }).first()).toBeChecked();
});
