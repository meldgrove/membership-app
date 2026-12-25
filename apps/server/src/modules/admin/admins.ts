import { Hono } from "hono";
import type { AdminEnv } from "../../http/env";

const router = new Hono<AdminEnv>();

export default router;
