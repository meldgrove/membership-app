import { Hono } from "hono";
import { logQuerySchema } from "@membership/shared/api/admin";
import { getDb } from "../../db/client";
import type { AdminEnv } from "../../http/env";
import { queryOf, requireAdmin } from "../../http/middleware";
import { listLog } from "../../services/log";

const router = new Hono<AdminEnv>();

router.get("/log", async (c) => {
  requireAdmin(c, "superadmin");
  return c.json(await listLog(getDb(), queryOf(c, logQuerySchema)));
});

export default router;
