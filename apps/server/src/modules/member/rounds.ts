import { Hono } from "hono";
import type { MemberEnv } from "../../http/env";

const router = new Hono<MemberEnv>();

export default router;
