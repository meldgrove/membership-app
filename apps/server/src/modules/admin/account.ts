import { Hono } from "hono";
import { eq, sql } from "drizzle-orm";
import { updateAdminMeSchema, type AdminMe } from "@membership/shared/api/admin";
import type { Admin } from "../../auth/admin";
import { config } from "../../config";
import { getDb } from "../../db/client";
import { users } from "../../db/schema";
import type { AdminEnv } from "../../http/env";
import { jsonBody, requireAdmin } from "../../http/middleware";

const router = new Hono<AdminEnv>();

const meOf = (admin: Admin): AdminMe => ({
  ...admin,
  appName: config().APP_NAME,
  appUrl: config().APP_URL,
});

router.get("/me", (c) => c.json(meOf(requireAdmin(c))));

router.patch("/me", async (c) => {
  const admin = requireAdmin(c);
  const { locale } = await jsonBody(c, updateAdminMeSchema);
  await getDb()
    .update(users)
    .set({ locale, updatedAt: sql`now()` })
    .where(eq(users.id, admin.id));
  return c.json(meOf({ ...admin, locale }));
});

export default router;
