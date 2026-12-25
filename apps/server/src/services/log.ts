import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { LogCategory, LogEntry } from "@membership/shared/api/admin";
import type { Page } from "@membership/shared/api/common";
import { config } from "../config";
import { addDays } from "../core/dates";
import { containing } from "../core/like";
import type { DbOrTx } from "../db/client";
import { auditLog } from "../db/schema";

type Filter = {
  q?: string;
  category?: LogCategory;
  organizationId?: string;
  from?: string;
  to?: string;
  limit: number;
  offset: number;
};

/** The first moment of a calendar day. */
const startOf = (day: string) => sql`${day}::date::timestamp at time zone ${config().TIME_ZONE}`;

/** Newest first. `from` and `to` are whole days. */
export async function listLog(db: DbOrTx, filter: Filter): Promise<Page<LogEntry>> {
  const pattern = filter.q && containing(filter.q);
  const where = and(
    pattern
      ? or(
          ilike(auditLog.action, pattern),
          ilike(auditLog.actorName, pattern),
          ilike(auditLog.organizationName, pattern),
          ilike(auditLog.subject, pattern),
        )
      : undefined,
    filter.category && eq(auditLog.category, filter.category),
    filter.organizationId ? eq(auditLog.organizationId, filter.organizationId) : undefined,
    filter.from ? sql`${auditLog.at} >= ${startOf(filter.from)}` : undefined,
    filter.to ? sql`${auditLog.at} < ${startOf(addDays(filter.to, 1))}` : undefined,
  );
  const [rows, total] = await Promise.all([
    db
      .select()
      .from(auditLog)
      .where(where)
      .orderBy(desc(auditLog.at), desc(auditLog.id))
      .limit(filter.limit)
      .offset(filter.offset),
    db.$count(auditLog, where),
  ]);
  return {
    items: rows.map((row) => ({
      id: String(row.id),
      at: row.at.toISOString(),
      category: row.category,
      action: row.action,
      actor: row.actorName,
      organization: row.organizationId ? { id: row.organizationId, name: row.organizationName ?? "" } : null,
      subject: row.subject,
    })),
    total,
  };
}
