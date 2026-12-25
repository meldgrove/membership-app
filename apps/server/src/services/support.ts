import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { SupportMessage, SupportThread, SupportThreadDetail } from "@membership/shared/api/member";
import { audit, type LogActor } from "../core/audit";
import type { DbOrTx, Tx } from "../db/client";
import { supportMessages, supportThreads } from "../db/schema";
import { notFound } from "../http/errors";

export async function threadMessages(db: DbOrTx, threadId: string): Promise<SupportMessage[]> {
  const rows = await db
    .select()
    .from(supportMessages)
    .where(eq(supportMessages.threadId, threadId))
    .orderBy(asc(supportMessages.createdAt), asc(supportMessages.id));
  return rows.map((row) => ({
    id: row.id,
    author: row.authorName,
    from: row.fromAdmin ? "admin" : "member",
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  }));
}

/**
 * Adds a message. One from the member opens the thread again. The thread's row
 * is locked first, so a message never gets a time before `readThread` saw it.
 */
export async function addMessage(
  tx: Tx,
  message: { threadId: string; author: LogActor; fromAdmin: boolean; body: string },
) {
  const [thread] = await tx
    .update(supportThreads)
    .set({ updatedAt: sql`clock_timestamp()`, ...(message.fromAdmin ? {} : { status: "open" as const }) })
    .where(eq(supportThreads.id, message.threadId))
    .returning();
  if (!thread) throw notFound();
  await tx.insert(supportMessages).values({
    threadId: thread.id,
    authorId: message.author.id,
    authorName: message.author.name || message.author.email,
    fromAdmin: message.fromAdmin,
    body: message.body,
    createdAt: sql`clock_timestamp()`,
  });
}

// Names in full: drizzle shortens columns to "id" here, which would mean the message's.
const unread = sql<boolean>`exists (
  select 1 from support_messages m
  where m.thread_id = support_threads.id and m.from_admin and m.created_at > support_threads.read_at
)`;

const toThread = (row: typeof supportThreads.$inferSelect, isUnread: boolean): SupportThread => ({
  id: row.id,
  subject: row.subject,
  status: row.status,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  unread: isUnread,
});

/** A person's own threads, newest activity first. */
export async function ownThreads(db: DbOrTx, userId: string): Promise<SupportThread[]> {
  const rows = await db
    .select({ thread: supportThreads, unread })
    .from(supportThreads)
    .where(eq(supportThreads.userId, userId))
    .orderBy(desc(supportThreads.updatedAt));
  return rows.map((row) => toThread(row.thread, row.unread));
}

/** One of the person's own threads; opening it marks it as read. */
export async function readThread(tx: Tx, threadId: string, userId: string): Promise<SupportThreadDetail> {
  const [row] = await tx
    .update(supportThreads)
    .set({ readAt: sql`clock_timestamp()` })
    .where(and(eq(supportThreads.id, threadId), eq(supportThreads.userId, userId)))
    .returning();
  if (!row) throw notFound();
  return { ...toThread(row, false), messages: await threadMessages(tx, row.id) };
}

type Sender = LogActor & { organization: { id: string; name: string } };

const logSent = (tx: Tx, sender: Sender) =>
  audit(tx, {
    category: "member",
    action: "support.message_sent",
    actor: sender,
    organization: sender.organization,
  });

export async function startThread(tx: Tx, sender: Sender, input: { subject: string; body: string }) {
  const [thread] = await tx
    .insert(supportThreads)
    .values({ userId: sender.id, subject: input.subject })
    .returning();
  await addMessage(tx, { threadId: thread!.id, author: sender, fromAdmin: false, body: input.body });
  await logSent(tx, sender);
  return readThread(tx, thread!.id, sender.id);
}

export async function writeToThread(tx: Tx, sender: Sender, threadId: string, body: string) {
  // Also refuses other people's threads before anything is written.
  await readThread(tx, threadId, sender.id);
  await addMessage(tx, { threadId, author: sender, fromAdmin: false, body });
  await logSent(tx, sender);
  return readThread(tx, threadId, sender.id);
}
