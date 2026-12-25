import { and, desc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import type {
  AdminRound,
  newOrganizationSchema,
  OrganizationDetail,
  OrganizationRow,
  updateOrganizationSchema,
} from "@membership/shared/api/admin";
import type { OrganizationState } from "@membership/shared/api/member";
import { MIN_RESPONDENTS, scoresOf } from "@membership/shared/scoring";
import type { Page } from "@membership/shared/api/common";
import type { z } from "zod";
import { audit } from "../core/audit";
import { today } from "../core/dates";
import { containing } from "../core/like";
import { organizationState } from "../core/organization";
import type { DbOrTx, Tx } from "../db/client";
import { organizations, rounds, submissions, supportThreads, users } from "../db/schema";
import { notFound, validationError } from "../http/errors";
import { memberRows } from "./members";
import { detachAdmins, invitePeople, lockOrganization, type By } from "./people";
import { lockOpenRound } from "./rounds";
import { runRows, toRun } from "./runs";

/*
 * The rule of core/organization.ts in SQL, for organizations named `o`.
 */
const hasEnded = (day: string) => sql`coalesce(o.membership_end < ${day}, false)`;
export const isActive = (day: string) => sql`(not o.paused and not ${hasEnded(day)})`;
const inState = (state: OrganizationState, day: string) =>
  ({
    active: isActive(day),
    paused: sql`(o.paused and not ${hasEnded(day)})`,
    ended: hasEnded(day),
  })[state];

type Row = {
  id: string;
  name: string;
  paused: boolean;
  members: number;
  invited: number;
  seats: number;
  membership_start: string;
  membership_end: string | null;
  last_active_on: string | null;
  round_number: number | null;
  round_open: boolean;
  round_respondents: number;
  round_invited: number;
};

/** By name. Reads how many people took part in the newest round, never its results. */
async function organizationRows(
  db: DbOrTx,
  where: SQL,
  page = { limit: 1, offset: 0 },
): Promise<OrganizationRow[]> {
  const { rows } = await db.execute<Row>(sql`
    select o.id, o.name, o.paused, o.seats,
      o.membership_start::text, o.membership_end::text,
      people.members, people.invited, people.last_active_on::text,
      newest.number as round_number, newest.closed_at is null as round_open,
      coalesce((newest.results->>'respondents')::int, (select count(*) from submissions s
        where s.round_id = newest.id and s.submitted_at is not null)) as round_respondents,
      coalesce(newest.invited, people.members) as round_invited
    from (select * from organizations o where ${where}
      order by lower(o.name), o.id limit ${page.limit} offset ${page.offset}) o
    cross join lateral (
      select count(*) as members, count(*) filter (where u.joined_at is null) as invited,
        max((select max(a.day) from activity_days a where a.user_id = u.id)) as last_active_on
      from users u where u.organization_id = o.id
    ) people
    left join lateral (
      select * from rounds r where r.organization_id = o.id order by r.number desc limit 1
    ) newest on true
    order by lower(o.name), o.id`);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    state: organizationState({ paused: row.paused, membershipEnd: row.membership_end }),
    members: row.members,
    invited: row.invited,
    seats: row.seats,
    membershipStart: row.membership_start,
    membershipEnd: row.membership_end,
    lastActiveOn: row.last_active_on,
    round:
      row.round_number === null
        ? null
        : {
            number: row.round_number,
            status: row.round_open ? "open" : "closed",
            respondents: row.round_respondents,
            invited: row.round_invited,
          },
  }));
}

export async function listOrganizations(
  db: DbOrTx,
  filter: { q?: string; state?: OrganizationState; limit: number; offset: number },
): Promise<Page<OrganizationRow>> {
  const where = sql.join(
    [
      filter.q ? sql`o.name ilike ${containing(filter.q)}` : sql`true`,
      filter.state ? inState(filter.state, today()) : sql`true`,
    ],
    sql` and `,
  );
  const { rows } = await db.execute<{ total: number }>(
    sql`select count(*) as total from organizations o where ${where}`,
  );
  return { items: await organizationRows(db, where, filter), total: rows[0]!.total };
}

/** Rounds, newest first. Scores only once closed, and only with enough respondents. */
async function adminRounds(db: DbOrTx, organizationId: string, people: number): Promise<AdminRound[]> {
  const [rows, submitted] = await Promise.all([
    db.select().from(rounds).where(eq(rounds.organizationId, organizationId)).orderBy(desc(rounds.number)),
    db.$count(
      submissions,
      and(
        isNotNull(submissions.submittedAt),
        inArray(
          submissions.roundId,
          db
            .select({ id: rounds.id })
            .from(rounds)
            .where(and(eq(rounds.organizationId, organizationId), sql`${rounds.closedAt} is null`)),
        ),
      ),
    ),
  ]);
  return rows.map((round) => {
    const respondents = round.results?.respondents ?? submitted;
    return {
      id: round.id,
      number: round.number,
      status: round.closedAt ? "closed" : "open",
      openedAt: round.openedAt.toISOString(),
      dueOn: round.dueOn,
      closedAt: round.closedAt?.toISOString() ?? null,
      respondents,
      invited: round.invited ?? people,
      scores:
        round.closedAt && round.results && respondents >= MIN_RESPONDENTS ? scoresOf(round.results) : null,
    };
  });
}

export async function organizationDetail(db: DbOrTx, id: string): Promise<OrganizationDetail> {
  const [organization] = await db.select().from(organizations).where(eq(organizations.id, id));
  const [row] = await organizationRows(db, sql`o.id = ${id}`);
  if (!organization || !row) throw notFound();
  const [people, roundList, runList, threads] = await Promise.all([
    memberRows(db, { organizationId: id }),
    adminRounds(db, id, row.members),
    runRows(db, id),
    db
      .select({
        id: supportThreads.id,
        subject: supportThreads.subject,
        status: supportThreads.status,
        updatedAt: supportThreads.updatedAt,
      })
      .from(supportThreads)
      .innerJoin(users, eq(users.id, supportThreads.userId))
      .where(eq(users.organizationId, id))
      .orderBy(desc(supportThreads.updatedAt)),
  ]);
  return {
    ...row,
    paused: organization.paused,
    notes: organization.notes,
    createdAt: organization.createdAt.toISOString(),
    people,
    rounds: roundList,
    focus: organization.focus,
    runs: runList.map((run) => ({
      ...toRun(run),
      lastNote: run.last?.note ?? null,
      learning: run.run.learning,
    })),
    threads: threads.map((thread) => ({ ...thread, updatedAt: thread.updatedAt.toISOString() })),
  };
}

function checkPeriod({
  membershipStart,
  membershipEnd,
}: {
  membershipStart: string;
  membershipEnd: string | null;
}) {
  if (membershipEnd && membershipEnd < membershipStart)
    throw validationError({ membershipEnd: "The membership cannot end before it starts" });
}

/** Creates the organization and invites its first lead. */
export async function createOrganization(
  tx: Tx,
  { lead, ...values }: z.infer<typeof newOrganizationSchema>,
  by: By,
): Promise<string> {
  checkPeriod(values);
  const [organization] = await tx.insert(organizations).values(values).returning();
  await audit(tx, { ...by, action: "organization.created", organization, subject: values.name });
  await invitePeople(tx, organization!, [{ ...lead, role: "lead" }], by);
  return organization!.id;
}

export async function updateOrganization(
  tx: Tx,
  id: string,
  { paused, ...changes }: z.infer<typeof updateOrganizationSchema>,
  by: By,
) {
  const before = await lockOrganization(tx, id);
  const after = { ...before, ...changes, paused: paused ?? before.paused };
  checkPeriod(after);
  if (after.seats < before.seats) {
    const people = await tx.$count(users, eq(users.organizationId, id));
    if (after.seats < people)
      throw validationError({ seats: `The organization already has ${people} people` });
  }
  await tx
    .update(organizations)
    .set({ ...changes, paused: after.paused })
    .where(eq(organizations.id, id));
  const entry = { ...by, organization: after, subject: after.name };
  const changed = (Object.keys(changes) as (keyof typeof changes)[]).some(
    (key) => after[key] !== before[key],
  );
  if (changed) await audit(tx, { ...entry, action: "organization.updated" });
  if (after.paused !== before.paused)
    await audit(tx, { ...entry, action: after.paused ? "organization.paused" : "organization.resumed" });
}

/** Deletes the organization with its people, answers and results. Admins among them keep their accounts. */
export async function deleteOrganization(tx: Tx, id: string, confirmName: string, by: By) {
  await lockOpenRound(tx, id);
  const organization = await lockOrganization(tx, id);
  if (confirmName !== organization.name)
    throw validationError({ confirmName: "This is not the name of the organization" });
  const people = await tx.select().from(users).where(eq(users.organizationId, id)).for("update");
  await detachAdmins(
    tx,
    id,
    people.filter((person) => person.adminRole).map((person) => person.id),
  );
  await tx.delete(organizations).where(eq(organizations.id, id));
  await audit(tx, { ...by, action: "organization.deleted", organization, subject: organization.name });
}
