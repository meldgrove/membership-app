import { defineConfig, devices } from "@playwright/test";
import { ADMIN_URL, APP_URL, DATABASE_URL, MAILPIT_SMTP_URL, PORT } from "./support/env";

/*
 * End-to-end tests: a real browser against the built apps (npm run build),
 * with the PostgreSQL and the Mailpit of compose.dev.yaml. One server serves
 * both apps, on a fresh database with the demo data.
 */
export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never", outputFolder: "../playwright-report" }]]
    : [["list"]],
  outputDir: "../test-results",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: APP_URL,
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    contextOptions: { reducedMotion: "reduce" },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node e2e/reset-database.mjs && node apps/server/dist/main.mjs",
    cwd: "..",
    url: `http://localhost:${PORT}/-/readyz`,
    timeout: 60_000,
    reuseExistingServer: false,
    stdout: "pipe",
    env: {
      NODE_ENV: "test",
      LOG_LEVEL: "warn",
      PORT: String(PORT),
      APP_URL,
      ADMIN_URL,
      DATABASE_URL,
      AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-e2e-secret",
      SMTP_URL: MAILPIT_SMTP_URL,
      MAIL_FROM: "Community <community@example.org>",
      TIME_ZONE: "Europe/Berlin",
      // Every test has a client address of its own (support/test.ts), so the
      // sign-in limits count per test.
      TRUST_PROXY: "1",
    },
  },
});
