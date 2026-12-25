import { Hono } from "hono";
import { settingsSchema } from "@membership/shared/api/admin";
import { audit } from "../../core/audit";
import { getSettings, putSettings } from "../../core/settings";
import { getDb } from "../../db/client";
import type { AdminEnv } from "../../http/env";
import { jsonBody, requireAdmin } from "../../http/middleware";

const router = new Hono<AdminEnv>();

router.get("/settings", async (c) => {
  requireAdmin(c, "superadmin");
  return c.json(await getSettings(getDb()));
});

router.put("/settings", async (c) => {
  const admin = requireAdmin(c, "superadmin");
  const settings = await jsonBody(c, settingsSchema);
  await getDb().transaction(async (tx) => {
    await putSettings(tx, settings);
    await audit(tx, { category: "admin", action: "settings.updated", actor: admin });
  });
  return c.json(settings);
});

export default router;
