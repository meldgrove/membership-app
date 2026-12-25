import { and, asc, count, desc, eq, inArray, notInArray, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Inbox, InboxItem, InboxStatus, InboxType } from "@membership/shared/api/admin";
import type { LocalizedText } from "@membership/shared/dimensions";
import { addDays, dayOf, daysBetween, today } from "../core/dates";
import { getDb, type DbOrTx, type Tx } from "../db/client";
import { inboxItems, organizations, users } from "../db/schema";
import { notFound } from "../http/errors";
import { isActive } from "./organizations";

const UNANSWERED_DAYS = 7;
const DUE_SOON_DAYS = 5;
const OVERDUE_DAYS = 14;
const ENDING_DAYS = 60;
const FAILED_EMAIL_DAYS = 14;
const EXCERPT_LENGTH = 160;

/** Something that needs an admin now. The key stays the same for as long as it is the same occurrence. */
type Reason = Pick<
  typeof inboxItems.$inferInsert,
  "type" | "key" | "organizationId" | "userId" | "data" | "href"
>;

async function messages(tx: Tx): Promise<Reason[]> {
  const { rows } = await tx.execute<{
    id: string;
    thread_id: string;
    subject: string;
    body: string;
    user_id: string;
    organization_id: string | null;
  }>(sql`
    select m.id, t.id as thread_id, t.subject, m.body, u.id as user_id, u.organization_id
    from support_threads t
    join users u on u.id = t.user_id
    cross join lateral (
      select id, body, from_admin from support_messages
      where thread_id = t.id order by created_at desc, id desc limit 1
    ) m
    where t.status = 'open' and not m.from_admin`);
  return rows.map((row) => {
    const text = row.body.replace(/\s+/g, " ").trim();
    const letters = [...text];
    return {
      type: "message",
      key: `message:${row.id}`,
      organizationId: row.organization_id,
      userId: row.user_id,
      data: {
        subject: row.subject,
        excerpt:
          letters.length > EXCERPT_LENGTH ? `${letters.slice(0, EXCERPT_LENGTH).join("").trimEnd()} …` : text,
      },
      href: `/support/${row.thread_id}`,
    };
  });
}

async function unansweredInvitations(tx: Tx, day: string): Promise<Reason[]> {
  const { rows } = await tx.execute<{ id: string; organization_id: string; invited_at: string }>(sql`
    select u.id, o.id as organization_id, u.invited_at
    from users u join organizations o on o.id = u.organization_id
    where u.joined_at is null and ${isActive(day)}`);
  return rows.flatMap((row) => {
    const invitedAt = new Date(row.invited_at);
    const days = daysBetween(dayOf(invitedAt), day);
    if (days < UNANSWERED_DAYS) return [];
    return {
      type: "invitation_unanswered",
      key: `invitation_unanswered:${row.id}:${invitedAt.toISOString()}`,
      organizationId: row.organization_id,
      userId: row.id,
      data: { days },
      href: `/organizations/${row.organization_id}`,
    };
  });
}

async function lowParticipation(tx: Tx, day: string): Promise<Reason[]> {
  const { rows } = await tx.execute<{
    id: string;
    number: number;
    due_on: string;
    organization_id: string;
    respondents: number;
    invited: number;
  }>(sql`
    select * from (
      select r.id, r.number, r.due_on::text, o.id as organization_id,
        (select count(*) from submissions s where s.round_id = r.id and s.submitted_at is not null) as respondents,
        (select count(*) from users u where u.organization_id = o.id) as invited
      from rounds r join organizations o on o.id = r.organization_id
      where r.closed_at is null and r.due_on <= ${addDays(day, DUE_SOON_DAYS)} and ${isActive(day)}
    ) open_rounds
    where respondents * 2 < invited`);
  return rows.map((row) => ({
    type: "low_participation",
    key: `low_participation:${row.id}`,
    organizationId: row.organization_id,
    userId: null,
    data: { number: row.number, respondents: row.respondents, invited: row.invited, dueOn: row.due_on },
    href: `/organizations/${row.organization_id}`,
  }));
}

async function stuckExperiments(tx: Tx, day: string): Promise<Reason[]> {
  const { rows } = await tx.execute<{
    id: string;
    organization_id: string;
    owner_id: string | null;
    title: LocalizedText;
    next_on: string | null;
    overdue: boolean;
    check_in_id: string | null;
  }>(sql`
    select * from (
      select r.id, r.organization_id, r.owner_id, e.title, r.next_check_in_on::text as next_on,
        coalesce(r.next_check_in_on <= ${addDays(day, -OVERDUE_DAYS)}, false) as overdue,
        (select case when c.state = 'stuck' then c.id end from check_ins c
          where c.run_id = r.id order by c.created_at desc, c.id desc limit 1) as check_in_id
      from runs r
      join organizations o on o.id = r.organization_id
      join experiments e on e.id = r.experiment_id
      where r.status = 'running' and ${isActive(day)}
    ) running
    where overdue or check_in_id is not null`);
  return rows.map((row) => ({
    type: "experiment_stuck",
    // One item per run: silence since then says more than the last check-in.
    key: `experiment_stuck:${row.overdue ? `${row.id}:${row.next_on}` : row.check_in_id}`,
    organizationId: row.organization_id,
    userId: row.owner_id,
    data: { titleDe: row.title.de, titleEn: row.title.en, reason: row.overdue ? "overdue" : "stuck" },
    href: `/organizations/${row.organization_id}`,
  }));
}

async function endingMemberships(tx: Tx, day: string): Promise<Reason[]> {
  const { rows } = await tx.execute<{ id: string; ends_on: string }>(sql`
    select o.id, o.membership_end::text as ends_on from organizations o
    where ${isActive(day)} and o.membership_end <= ${addDays(day, ENDING_DAYS)}`);
  return rows.map((row) => ({
    type: "membership_ending",
    key: `membership_ending:${row.id}:${row.ends_on}`,
    organizationId: row.id,
    userId: null,
    data: { endsOn: row.ends_on },
    href: `/organizations/${row.id}`,
  }));
}

async function failedEmails(tx: Tx): Promise<Reason[]> {
  const { rows } = await tx.execute<{
    id: string;
    kind: string;
    recipient: string;
    last_error: string | null;
    user_id: string | null;
    organization_id: string | null;
  }>(sql`
    select e.id, e.kind, e.recipient, e.last_error, e.user_id, u.organization_id
    from emails e left join users u on u.id = e.user_id
    where e.status = 'failed' and e.created_at > now() - make_interval(days => ${FAILED_EMAIL_DAYS})
      -- Codes are useless by the time anyone could act.
      and not (e.kind = 'sign_in_code' and e.last_error like 'expired %')`);
  return rows.map((row) => ({
    type: "email_failed",
    key: `email_failed:${row.id}`,
    organizationId: row.organization_id,
    userId: row.user_id,
    data: { kind: row.kind, recipient: row.recipient, error: row.last_error },
    href: row.organization_id ? `/organizations/${row.organization_id}` : "/inbox",
  }));
}

/**
 * Finds what needs an admin, and settles items whose reason has gone. Safe to
 * run at any time; parallel runs wait for each other. What an admin marked as
 * done stays done; what settled itself opens again when its reason returns.
 */
export async function refreshInbox() {
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('membership.inbox'))`);
    const day = today();
    const reasons = [
      ...(await messages(tx)),
      ...(await unansweredInvitations(tx, day)),
      ...(await lowParticipation(tx, day)),
      ...(await stuckExperiments(tx, day)),
      ...(await endingMemberships(tx, day)),
      ...(await failedEmails(tx)),
    ];
    const keys = reasons.map((reason) => reason.key);
    await tx
      .update(inboxItems)
      .set({ status: "done", snoozedUntil: null, doneAt: sql`now()`, doneBy: null })
      .where(
        and(
          inArray(inboxItems.status, ["open", "snoozed"]),
          keys.length > 0 ? notInArray(inboxItems.key, keys) : undefined,
        ),
      );
    await tx
      .update(inboxItems)
      .set({ status: "open", snoozedUntil: null })
      .where(and(eq(inboxItems.status, "snoozed"), sql`${inboxItems.snoozedUntil} <= ${day}`));
    if (keys.length === 0) return;
    await tx
      .update(inboxItems)
      .set({ status: "open", doneAt: null, createdAt: sql`now()` })
      .where(
        and(eq(inboxItems.status, "done"), sql`${inboxItems.doneBy} is null`, inArray(inboxItems.key, keys)),
      );
    await tx
      .insert(inboxItems)
      .values(reasons)
      .onConflictDoUpdate({
        target: inboxItems.key,
        set: { data: sql`excluded.data`, href: sql`excluded.href` },
      });
  });
}

const assignees = alias(users, "assignees");

/** Items as the admin app shows them. */
async function itemRows(
  db: DbOrTx,
  where: SQL | undefined,
  order: SQL[] = [],
  page?: { limit: number; offset: number },
): Promise<InboxItem[]> {
  const query = db
    .select({
      item: inboxItems,
      organization: { id: organizations.id, name: organizations.name },
      person: { id: users.id, name: users.name, email: users.email },
      assignee: { id: assignees.id, name: assignees.name, email: assignees.email },
    })
    .from(inboxItems)
    .leftJoin(organizations, eq(organizations.id, inboxItems.organizationId))
    .leftJoin(users, eq(users.id, inboxItems.userId))
    .leftJoin(assignees, eq(assignees.id, inboxItems.assigneeId))
    .where(where)
    .orderBy(...order, asc(inboxItems.id));
  const rows = await (page ? query.limit(page.limit).offset(page.offset) : query);
  return rows.map(({ item, organization, person, assignee }) => ({
    id: item.id,
    type: item.type,
    status: item.status,
    organization,
    person,
    data: item.data,
    href: item.href,
    assignee: assignee && { id: assignee.id, name: assignee.name || assignee.email },
    createdAt: item.createdAt.toISOString(),
    snoozedUntil: item.snoozedUntil,
    doneAt: item.doneAt?.toISOString() ?? null,
    doneBy: item.doneBy,
  }));
}

export async function inboxItem(db: DbOrTx, id: string): Promise<InboxItem> {
  const [item] = await itemRows(db, eq(inboxItems.id, id));
  if (!item) throw notFound();
  return item;
}

const ORDER: Record<InboxStatus, SQL[]> = {
  open: [asc(inboxItems.createdAt)],
  snoozed: [asc(inboxItems.snoozedUntil), asc(inboxItems.createdAt)],
  done: [desc(inboxItems.doneAt)],
};

/** `assigneeId` and `type` narrow the items; the counts always cover the whole inbox. */
export async function listInbox(
  db: DbOrTx,
  filter: { status: InboxStatus; type?: InboxType; assigneeId?: string; limit: number; offset: number },
): Promise<Inbox> {
  const where = and(
    eq(inboxItems.status, filter.status),
    filter.type && eq(inboxItems.type, filter.type),
    filter.assigneeId ? eq(inboxItems.assigneeId, filter.assigneeId) : undefined,
  );
  const [items, total, groups] = await Promise.all([
    itemRows(db, where, ORDER[filter.status], filter),
    db.$count(inboxItems, where),
    db
      .select({ status: inboxItems.status, type: inboxItems.type, count: count() })
      .from(inboxItems)
      .groupBy(inboxItems.status, inboxItems.type),
  ]);
  const counts = { open: 0, snoozed: 0, done: 0 };
  const types: Inbox["types"] = {};
  for (const group of groups) {
    counts[group.status] += group.count;
    if (group.status === "open") types[group.type] = group.count;
  }
  return { items, total, counts, types };
}
