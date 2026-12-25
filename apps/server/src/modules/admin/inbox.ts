import { and, eq, isNotNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import {
  inboxQuerySchema,
  updateInboxSchema,
  type Inbox,
  type InboxItem,
} from "@membership/shared/api/admin";
import type { z } from "zod";
import type { Admin } from "../../auth/admin";
import { today } from "../../core/dates";
import { getDb, type Tx } from "../../db/client";
import { inboxItems, users } from "../../db/schema";
import type { AdminEnv } from "../../http/env";
import { notFound, validationError } from "../../http/errors";
import { idParam, jsonBody, queryOf, requireAdmin } from "../../http/middleware";
import { inboxItem, listInbox } from "../../services/inbox";

const router = new Hono<AdminEnv>();

router.get("/inbox", async (c) => {
  const admin = requireAdmin(c);
  const { mine, ...query } = queryOf(c, inboxQuerySchema);
  return c.json(
    (await listInbox(getDb(), { ...query, assigneeId: mine ? admin.id : undefined })) satisfies Inbox,
  );
});

async function changesFor(tx: Tx, change: z.infer<typeof updateInboxSchema>, admin: Admin) {
  if ("assigneeId" in change) {
    if (change.assigneeId) {
      const [assignee] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, change.assigneeId), isNotNull(users.adminRole)))
        .for("key share");
      if (!assignee) throw validationError({ assigneeId: "This person is not an admin" });
    }
    return { assigneeId: change.assigneeId };
  }
  if (change.status === "snoozed") {
    if (change.until <= today()) throw validationError({ until: "Choose a day after today" });
    return { status: change.status, snoozedUntil: change.until, doneAt: null, doneBy: null };
  }
  const done = change.status === "done";
  return {
    status: change.status,
    snoozedUntil: null,
    doneAt: done ? sql`now()` : null,
    doneBy: done ? admin.name || admin.email : null,
  };
}

router.patch("/inbox/:id", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  const change = await jsonBody(c, updateInboxSchema);
  const item = await getDb().transaction(async (tx) => {
    const changed = await tx
      .update(inboxItems)
      .set(await changesFor(tx, change, admin))
      .where(eq(inboxItems.id, id))
      .returning({ id: inboxItems.id });
    if (changed.length === 0) throw notFound();
    return inboxItem(tx, id);
  });
  return c.json(item satisfies InboxItem);
});

export default router;
