import { addOrganization, addPerson } from "../support/database";
import { ADMIN_URL } from "../support/env";
import { newestEmail } from "../support/mailpit";
import { signIn, signInAdmin } from "../support/sign-in";
import { expect, test } from "../support/test";

test("a member writes a message, and an admin answers it from the inbox", async ({ page, context }) => {
  const organization = await addOrganization();
  const member = await addPerson({ name: "Mika Beispiel", organizationId: organization.id });
  const admin = await addPerson({ name: "Robin Muster", adminRole: "admin" });
  const subject = `Frage von ${organization.name}`;
  await signIn(page, member);

  await page.goto("/support");
  await page.getByRole("button", { name: "Neue Nachricht" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Betreff").fill(subject);
  await dialog.getByLabel("Nachricht", { exact: true }).fill("Wie laden wir mehr Leute ein?");
  await dialog.getByRole("button", { name: "Nachricht senden" }).click();
  await expect(page.getByRole("heading", { name: subject, level: 1 })).toBeVisible();
  const conversation = page.url();

  const adminPage = await context.newPage();
  await signInAdmin(adminPage, admin);
  await adminPage.goto(`${ADMIN_URL}/inbox`);
  const item = adminPage.getByRole("listitem").filter({ hasText: subject });
  await expect(item).toContainText("Wie laden wir mehr Leute ein?");
  await item.getByRole("link").click();
  await adminPage.getByLabel("Deine Antwort").fill("Unter Team, mit der E-Mail-Adresse.");
  await adminPage.getByRole("button", { name: "Antwort senden" }).click();
  await expect(adminPage.getByRole("list", { name: "Verlauf" })).toContainText("Unter Team");
  // Answering settles the inbox item.
  await adminPage.goto(`${ADMIN_URL}/inbox`);
  await expect(adminPage.getByRole("heading", { name: "Posteingang" })).toBeVisible();
  await expect(item).toBeHidden();

  expect((await newestEmail(member.email, /^Antwort auf/)).Text).toContain(conversation);
  await page.goto("/");
  await expect(page.getByText("1 ungelesene Antwort")).toBeAttached();
  await page.getByRole("link", { name: "Hilfe" }).click();
  await page.getByRole("link", { name: new RegExp(subject) }).click();
  await expect(page.getByText("Unter Team, mit der E-Mail-Adresse.")).toBeVisible();
  await expect(page.getByText("1 ungelesene Antwort")).not.toBeAttached();
});
