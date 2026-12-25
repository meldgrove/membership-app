import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { updateThreadSchema, type AdminThread } from "@membership/shared/api/admin";
import { newMessageSchema } from "@membership/shared/api/member";
import { audit } from "../../core/audit";
import { getDb, type DbOrTx } from "../../db/client";
import { organizations, supportThreads, users } from "../../db/schema";
import { sendEmail } from "../../email/enqueue";
import type { AdminEnv } from "../../http/env";
import { notFound } from "../../http/errors";
import { idParam, jsonBody, requireAdmin } from "../../http/middleware";
import { refreshInbox } from "../../services/inbox";
import { addMessage, threadMessages } from "../../services/support";
import { supportReplyEmail } from "../../services/support-email";

const router = new Hono<AdminEnv>();

async function findThread(db: DbOrTx, id: string) {
  const [row] = await db
    .select({
      thread: supportThreads,
      person: { id: users.id, name: users.name, email: users.email, locale: users.locale },
      organization: { id: organizations.id, name: organizations.name },
    })
    .from(supportThreads)
    .innerJoin(users, eq(users.id, supportThreads.userId))
    .leftJoin(organizations, eq(organizations.id, users.organizationId))
    .where(eq(supportThreads.id, id));
  if (!row) throw notFound();
  return row;
}

async function threadFor(db: DbOrTx, id: string): Promise<AdminThread> {
  const { thread, person, organization } = await findThread(db, id);
  return {
    id: thread.id,
    subject: thread.subject,
    status: thread.status,
    createdAt: thread.createdAt.toISOString(),
    person: { id: person.id, name: person.name, email: person.email },
    organization,
    messages: await threadMessages(db, id),
  };
}

router.get("/support/:id", async (c) => {
  requireAdmin(c);
  return c.json(await threadFor(getDb(), idParam(c)));
});

router.post("/support/:id/messages", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  const { body } = await jsonBody(c, newMessageSchema);
  await getDb().transaction(async (tx) => {
    const { thread, person, organization } = await findThread(tx, id);
    await addMessage(tx, { threadId: id, author: admin, fromAdmin: true, body });
    await sendEmail(
      tx,
      person,
      supportReplyEmail(person.locale, {
        threadId: id,
        subject: thread.subject,
        author: admin.name || admin.email,
        body,
      }),
    );
    await audit(tx, { category: "admin", action: "support.replied", actor: admin, organization });
  });
  await refreshInbox();
  return c.json(await threadFor(getDb(), id), 201);
});

router.patch("/support/:id", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  const { status } = await jsonBody(c, updateThreadSchema);
  await getDb().transaction(async (tx) => {
    const [before] = await tx.select().from(supportThreads).where(eq(supportThreads.id, id)).for("update");
    const { organization } = await findThread(tx, id);
    if (before!.status === status) return;
    await tx.update(supportThreads).set({ status }).where(eq(supportThreads.id, id));
    await audit(tx, {
      category: "admin",
      action: status === "closed" ? "support.closed" : "support.reopened",
      actor: admin,
      organization,
    });
  });
  await refreshInbox();
  return c.json(await threadFor(getDb(), id));
});

export default router;
