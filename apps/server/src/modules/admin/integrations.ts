import { Hono } from "hono";
import { emailSettingsSchema } from "@membership/shared/api/admin";
import { getDb } from "../../db/client";
import type { AdminEnv } from "../../http/env";
import { jsonBody, requireAdmin } from "../../http/middleware";
import {
  getEmailIntegration,
  resetEmailIntegration,
  saveEmailIntegration,
  testCurrentEmail,
} from "../../services/integrations";

const router = new Hono<AdminEnv>();

router.get("/integrations/email", async (c) => {
  requireAdmin(c, "superadmin");
  return c.json(await getEmailIntegration(getDb()));
});

router.put("/integrations/email", async (c) => {
  const admin = requireAdmin(c, "superadmin");
  const input = await jsonBody(c, emailSettingsSchema);
  await saveEmailIntegration(getDb(), input, admin);
  return c.json(await getEmailIntegration(getDb()));
});

router.delete("/integrations/email", async (c) => {
  const admin = requireAdmin(c, "superadmin");
  await resetEmailIntegration(getDb(), admin);
  return c.json(await getEmailIntegration(getDb()));
});

router.post("/integrations/email/test", async (c) => {
  const admin = requireAdmin(c, "superadmin");
  await testCurrentEmail(getDb(), admin);
  return c.json({ ok: true });
});

export default router;
