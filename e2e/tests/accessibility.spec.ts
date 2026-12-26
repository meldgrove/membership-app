import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { addPerson } from "../support/database";
import { ADMIN_URL } from "../support/env";
import { signIn, signInAdmin } from "../support/sign-in";
import { expect, test } from "../support/test";

/*
 * WCAG 2.1 AA, as far as a program can tell, in light and dark. Uses the demo
 * data, because it fills every page.
 */
async function check(page: Page, heading: string | RegExp) {
  await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveClass(colorScheme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
    // Colors fade over from one scheme to the other: measure at the end.
    await page.evaluate(() =>
      Promise.allSettled(
        document
          .getAnimations()
          .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
          .map((animation) => animation.finished),
      ),
    );
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const found = violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.html}`));
    expect.soft(found, `${page.url()}, ${colorScheme}`).toEqual([]);
  }
}

/** Opens the first link in the page's main part whose address starts with `path`. */
async function openFirst(page: Page, path: string) {
  const href = await page.getByRole("main").locator(`a[href^="${path}"]`).first().getAttribute("href");
  await page.goto(new URL(href!, page.url()).href);
}

test("the membership app is accessible", async ({ page }) => {
  test.slow();
  await page.goto("/sign-in");
  await check(page, "Anmelden");
  await signIn(page, { email: "lead@example.org" });
  for (const [path, heading] of [
    ["/", "Hallo Lena"],
    ["/check", "KI-Check"],
    ["/results", "Ergebnisse"],
    ["/results/governance", "Governance"],
    ["/experiments", "Experimente"],
    ["/team", "Team"],
    ["/support", "Hilfe"],
    ["/settings", "Einstellungen"],
  ] as const) {
    await page.goto(path);
    await check(page, heading);
  }
  await page.goto("/check");
  await openFirst(page, "/check/");
  await page.goto(`${page.url().split("?")[0]}?step=intro`);
  await check(page, "Wer eure Antworten sieht");
  await page.getByRole("button", { name: "Los geht’s" }).click();
  await page.getByRole("radio").first().check();
  await check(page, "Ausrichtung");
  await page.goto("/experiments");
  await openFirst(page, "/experiments/runs/");
  await check(page, "Zwischenstand");
  await openFirst(page, "/experiments/");
  await check(page, "So geht ihr vor");
  await page.goto("/support");
  await openFirst(page, "/support/");
  await check(page, "Können wir die vierte Runde verlängern?");
});

test("the admin app is accessible", async ({ page }) => {
  test.slow();
  await signInAdmin(page, await addPerson({ name: "Toni Muster", adminRole: "superadmin" }));
  for (const [path, heading] of [
    ["/", "Hallo Toni"],
    ["/inbox", "Posteingang"],
    ["/organizations", "Organisationen"],
    ["/members", "Mitglieder"],
    ["/analytics", "Auswertung"],
  ] as const) {
    await page.goto(ADMIN_URL + path);
    await check(page, heading);
  }
});

test("the admin app's settings and content are accessible", async ({ page }) => {
  test.slow();
  await signInAdmin(page, await addPerson({ name: "Toni Muster", adminRole: "superadmin" }));
  for (const [path, heading] of [
    ["/content/statements", "Aussagen"],
    ["/content/experiments", "Experimente"],
    ["/settings/admins", "Admins"],
    ["/settings/rounds", "Runden"],
    ["/settings/integrations", "Integrationen"],
    ["/log", "Protokoll"],
    ["/profile", "Einstellungen"],
    ["/signed-out", "Du bist abgemeldet"],
  ] as const) {
    await page.goto(ADMIN_URL + path);
    await check(page, heading);
  }
});

test("the admin app's pages about one thing are accessible", async ({ page }) => {
  test.slow();
  await signInAdmin(page, await addPerson({ name: "Toni Muster", adminRole: "superadmin" }));
  await page.goto(`${ADMIN_URL}/organizations?q=Beispielwerk`);
  await openFirst(page, "/organizations/");
  await check(page, "Beispielwerk e. V.");
  await page.goto(`${ADMIN_URL}/inbox?type=message`);
  await openFirst(page, "/support/");
  await expect(page.getByRole("list", { name: "Verlauf" })).toBeVisible();
  await check(page, /./);
  await page.goto(`${ADMIN_URL}/content/experiments`);
  await openFirst(page, "/content/experiments/");
  await expect(page.getByRole("button", { name: "Schritt hinzufügen" })).toBeVisible();
  await check(page, /./);
});
