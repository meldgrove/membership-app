import { sql, type SQL } from "drizzle-orm";
import type { MemberRow } from "@membership/shared/api/admin";
import type { Page } from "@membership/shared/api/common";
import type { MemberRole } from "@membership/shared/roles";
import { containing } from "../core/like";
import type { DbOrTx } from "../db/client";
import { notFound } from "../http/errors";

type Filter = {
  id?: string;
  q?: string;
  organizationId?: string;
  status?: MemberRow["status"];
  role?: MemberRole;
};

function matching({ id, q, organizationId, status, role }: Filter): SQL {
  const conditions = [sql`u.organization_id is not null`];
  if (id) conditions.push(sql`u.id = ${id}`);
  if (organizationId) conditions.push(sql`u.organization_id = ${organizationId}`);
  if (role) conditions.push(sql`u.role = ${role}`);
  if (status) conditions.push(status === "active" ? sql`u.joined_at is not null` : sql`u.joined_at is null`);
  if (q) {
    const pattern = containing(q);
    conditions.push(sql`(u.name ilike ${pattern} or u.email ilike ${pattern} or o.name ilike ${pattern})`);
  }
  return sql.join(conditions, sql` and `);
}

type Row = {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  joined: boolean;
  organization_id: string;
  organization_name: string;
  invited_at: string;
  last_active_on: string | null;
  answered: boolean | null;
};

/** Members by name; people without a name by their address. Whether they answered, never what. */
export async function memberRows(
  db: DbOrTx,
  filter: Filter,
  page?: { limit: number; offset: number },
): Promise<MemberRow[]> {
  const { rows } = await db.execute<Row>(sql`
    select u.id, u.name, u.email, u.role, u.joined_at is not null as joined, u.invited_at,
      o.id as organization_id, o.name as organization_name,
      (select max(a.day)::text from activity_days a where a.user_id = u.id) as last_active_on,
      (select exists (select 1 from submissions s
          where s.round_id = r.id and s.user_id = u.id and s.submitted_at is not null)
        from rounds r where r.organization_id = o.id order by r.number desc limit 1) as answered
    from users u join organizations o on o.id = u.organization_id
    where ${matching(filter)}
    order by lower(coalesce(nullif(u.name, ''), u.email)), u.id
    ${page ? sql`limit ${page.limit} offset ${page.offset}` : sql``}`);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    status: row.joined ? "active" : "invited",
    organization: { id: row.organization_id, name: row.organization_name },
    invitedAt: new Date(row.invited_at).toISOString(),
    lastActiveOn: row.last_active_on,
    answered: row.answered,
  }));
}

export async function listMembers(
  db: DbOrTx,
  filter: Filter & { limit: number; offset: number },
): Promise<Page<MemberRow>> {
  const { rows } = await db.execute<{ total: number }>(sql`
    select count(*) as total from users u join organizations o on o.id = u.organization_id
    where ${matching(filter)}`);
  return { items: await memberRows(db, filter, filter), total: rows[0]!.total };
}

export async function memberRow(db: DbOrTx, id: string): Promise<MemberRow> {
  const [row] = await memberRows(db, { id });
  if (!row) throw notFound();
  return row;
}
