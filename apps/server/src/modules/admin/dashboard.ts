import { Hono } from "hono";
import type { AdminDashboard } from "@membership/shared/api/admin";
import { hasAdminRole } from "@membership/shared/roles";
import { getDb } from "../../db/client";
import type { AdminEnv } from "../../http/env";
import { requireAdmin } from "../../http/middleware";
import { growth, keyNumbers, lastMonths, openRounds } from "../../services/analytics";
import { listInbox } from "../../services/inbox";
import { listLog } from "../../services/log";

const INBOX_ROWS = 5;
const LOG_ROWS = 8;

const router = new Hono<AdminEnv>();

router.get("/dashboard", async (c) => {
  const { role } = requireAdmin(c);
  const db = getDb();
  const [numbers, inbox, months, rounds, log] = await Promise.all([
    keyNumbers(db),
    listInbox(db, { status: "open", limit: INBOX_ROWS, offset: 0 }),
    growth(db, lastMonths(12)),
    openRounds(db),
    // The log is for superadmins.
    hasAdminRole(role, "superadmin") ? listLog(db, { limit: LOG_ROWS, offset: 0 }) : { items: [] },
  ]);
  return c.json({
    ...numbers,
    inbox: { open: inbox.counts.open, items: inbox.items },
    growth: months,
    openRounds: rounds,
    recent: log.items,
  } satisfies AdminDashboard);
});

export default router;
