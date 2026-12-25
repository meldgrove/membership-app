import type { LogCategory } from "@membership/shared/api/admin";
import type { DbOrTx } from "../db/client";
import { auditLog } from "../db/schema";

export type LogActor = { id: string; name: string; email: string };

/**
 * Writes the log that superadmins read. Names only: never answers, message
 * texts, codes or tokens. Without an actor, the app itself acted.
 */
export async function audit(
  db: DbOrTx,
  entry: {
    category: LogCategory;
    action: string;
    actor?: LogActor | null;
    organization?: { id: string; name: string } | null;
    subject?: string | null;
  },
) {
  await db.insert(auditLog).values({
    category: entry.category,
    action: entry.action,
    actorId: entry.actor?.id ?? null,
    actorName: entry.actor ? entry.actor.name || entry.actor.email : null,
    organizationId: entry.organization?.id ?? null,
    organizationName: entry.organization?.name ?? null,
    subject: entry.subject?.slice(0, 300) ?? null,
  });
}
