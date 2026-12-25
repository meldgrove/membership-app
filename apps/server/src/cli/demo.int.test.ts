import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LOG_ACTIONS } from "@membership/shared/log-actions";
import { getDb } from "../db/client";
import { auditLog, emails, organizations, rounds } from "../db/schema";
import { resetDatabase } from "../test/helpers";
import { createDemo } from "./demo";

beforeEach(async () => {
  await resetDatabase();
  vi.spyOn(process.stdout, "write").mockReturnValue(true);
});
afterEach(() => vi.restoreAllMocks());

it("fills an empty database once, and sends no email", async () => {
  await createDemo();
  expect(await getDb().$count(organizations)).toBe(9);
  expect((await getDb().select().from(rounds)).filter((round) => !round.closedAt)).toHaveLength(2);
  expect((await getDb().select().from(emails)).map((email) => email.status)).toEqual(["failed"]);
  for (const { action } of await getDb().select().from(auditLog)) expect(LOG_ACTIONS).toContain(action);
  await expect(createDemo()).rejects.toThrow("already has organizations");
});
