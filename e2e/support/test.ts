import { randomInt } from "node:crypto";
import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

/** Every test comes from a client address of its own, because sign-ins are limited per address. */
export const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright wants a destructured parameter
  extraHTTPHeaders: async ({}, use) => {
    await use({ "x-forwarded-for": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}` });
  },
});
