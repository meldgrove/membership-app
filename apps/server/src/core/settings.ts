import { eq, sql } from "drizzle-orm";
import { settingsSchema, type Settings } from "@membership/shared/api/admin";
import type { DbOrTx } from "../db/client";
import { settings } from "../db/schema";

export const DEFAULT_SETTINGS: Settings = { roundEveryMonths: 3, roundDays: 21 };
const KEY = "rounds";

export async function getSettings(db: DbOrTx): Promise<Settings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY));
  return settingsSchema.parse({ ...DEFAULT_SETTINGS, ...row?.value });
}

export async function putSettings(db: DbOrTx, value: Settings) {
  await db
    .insert(settings)
    .values({ key: KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: sql`now()` } });
}
