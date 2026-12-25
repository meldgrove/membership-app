import { Hono } from "hono";
import { analyticsQuerySchema } from "@membership/shared/api/admin";
import { getDb } from "../../db/client";
import type { AdminEnv } from "../../http/env";
import { queryOf, requireAdmin } from "../../http/middleware";
import { analytics } from "../../services/analytics";

const router = new Hono<AdminEnv>();

router.get("/analytics", async (c) => {
  requireAdmin(c);
  return c.json(await analytics(getDb(), queryOf(c, analyticsQuerySchema).months));
});

export default router;
