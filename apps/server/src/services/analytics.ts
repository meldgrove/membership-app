import { sql } from "drizzle-orm";
import type { AdminDashboard, Analytics, Kpi } from "@membership/shared/api/admin";
import { MIN_RESPONDENTS, peerAverage, scoresOf, type RoundResults } from "@membership/shared/scoring";
import { config } from "../config";
import { addDays, addMonths, today } from "../core/dates";
import type { DbOrTx } from "../db/client";
import { isActive } from "./organizations";

/*
 * Numbers for admins. People who left are gone from the database, so past
 * months count those who are still there. "Members" are people of an
 * organization who signed in at least once. Months and days are calendar ones
 * in TIME_ZONE.
 */
const ACTIVE_DAYS = 30;
const ENGAGEMENT_ROWS = 50;

const dayIn = (column: string) => sql`(${sql.raw(column)} at time zone ${config().TIME_ZONE})::date`;

/** On `day`, for organizations `o`: added or begun by then, and not over. Pauses in the past are not known. */
const existedOn = (day: ReturnType<typeof sql>) => sql`
  least(o.membership_start, ${dayIn("o.created_at")}) <= ${day}
  and (o.membership_end is null or o.membership_end >= ${day})`;
const joinedBy = (day: ReturnType<typeof sql>) => sql`
  u.organization_id is not null and ${dayIn("u.joined_at")} <= ${day}`;

type Month = { month: string; first: string; last: string };

/** The last months up to this one, oldest first. This month ends today. */
export function lastMonths(count: number, day = today()): Month[] {
  const current = `${day.slice(0, 7)}-01`;
  return Array.from({ length: count }, (_, index) => {
    const first = addMonths(current, index + 1 - count);
    const end = addDays(addMonths(first, 1), -1);
    return { month: first.slice(0, 7), first, last: end < day ? end : day };
  });
}

/** A table `m (first, last)` with one row per month. */
const monthTable = (months: Month[]) => sql`
  unnest(${sql.param(months.map((month) => month.first))}::date[], ${sql.param(
    months.map((month) => month.last),
  )}::date[]) as m (first, last)`;

async function one<T>(db: DbOrTx, query: ReturnType<typeof sql>): Promise<T> {
  const { rows } = await db.execute(query);
  return rows[0] as T;
}

export async function growth(db: DbOrTx, months: Month[]): Promise<AdminDashboard["growth"]> {
  const { rows } = await db.execute<{ members: number; organizations: number }>(sql`
    select
      (select count(*) from users u where ${joinedBy(sql`m.last`)}) as members,
      (select count(*) from organizations o where ${existedOn(sql`m.last`)}) as organizations
    from ${monthTable(months)} order by m.first`);
  return rows.map((row, index) => ({ month: months[index]!.month, ...row }));
}

/** Each number today and 30 days ago. */
export async function keyNumbers(
  db: DbOrTx,
): Promise<Pick<AdminDashboard, "organizations" | "members" | "activeMembers" | "runningExperiments">> {
  const now = today();
  const at = (day: string) => {
    const on = sql`${day}::date`;
    return sql`select
      (select count(*) from organizations o where ${existedOn(on)}) as organizations,
      (select count(*) from users u where ${joinedBy(on)}) as members,
      (select count(distinct a.user_id) from activity_days a join users u on u.id = a.user_id
        where u.organization_id is not null and a.day > ${addDays(day, -ACTIVE_DAYS)} and a.day <= ${on}) as active,
      (select count(*) from runs r
        where r.started_on <= ${on} and (r.finished_at is null or ${dayIn("r.finished_at")} > ${on})) as runs`;
  };
  type Numbers = { organizations: number; members: number; active: number; runs: number };
  const [current, before] = await Promise.all([
    one<Numbers>(db, at(now)),
    one<Numbers>(db, at(addDays(now, -ACTIVE_DAYS))),
  ]);
  // Before the first organization there was nothing to count.
  const known = before.organizations > 0;
  const kpi = (key: keyof Numbers): Kpi => ({ value: current[key], previous: known ? before[key] : null });
  return {
    organizations: kpi("organizations"),
    members: kpi("members"),
    activeMembers: kpi("active"),
    runningExperiments: kpi("runs"),
  };
}

export async function openRounds(db: DbOrTx): Promise<AdminDashboard["openRounds"]> {
  const { rows } = await db.execute<{
    id: string;
    name: string;
    number: number;
    due_on: string;
    respondents: number;
    invited: number;
  }>(sql`
    select o.id, o.name, r.number, r.due_on::text,
      (select count(*) from submissions s where s.round_id = r.id and s.submitted_at is not null) as respondents,
      (select count(*) from users u where u.organization_id = o.id) as invited
    from rounds r join organizations o on o.id = r.organization_id
    where r.closed_at is null
    order by r.due_on, lower(o.name)`);
  return rows.map(({ id, name, number, due_on, respondents, invited }) => ({
    organization: { id, name },
    number,
    dueOn: due_on,
    respondents,
    invited,
  }));
}

async function monthly(db: DbOrTx, months: Month[]): Promise<Analytics["months"]> {
  const [totals, { rows }] = await Promise.all([
    growth(db, months),
    db.execute<{ active: number; started: number; finished: number; participation: number | null }>(sql`
      select
        (select count(distinct a.user_id) from activity_days a join users u on u.id = a.user_id
          where u.organization_id is not null and a.day between m.first and m.last) as active,
        (select count(*) from runs r where r.started_on between m.first and m.last) as started,
        (select count(*) from runs r where ${dayIn("r.finished_at")} between m.first and m.last) as finished,
        (select sum((r.results->>'respondents')::int)::float8 / nullif(sum(r.invited), 0) from rounds r
          where ${dayIn("r.closed_at")} between m.first and m.last) as participation
      from ${monthTable(months)} order by m.first`),
  ]);
  return totals.map((total, index) => {
    const { active, started, finished, participation } = rows[index]!;
    return { ...total, active, experimentsStarted: started, experimentsFinished: finished, participation };
  });
}

async function weekly(db: DbOrTx, weeks: number): Promise<Analytics["weeks"]> {
  const day = today();
  const monday = addDays(day, -((new Date(day).getUTCDay() + 6) % 7));
  const mondays = Array.from({ length: weeks }, (_, index) => addDays(monday, (index + 1 - weeks) * 7));
  const { rows } = await db.execute<{ week: string; active: number }>(sql`
    select w.monday::text as week, count(distinct u.id) as active
    from unnest(${sql.param(mondays)}::date[]) as w (monday)
    left join activity_days a on a.day between w.monday and w.monday + 6
    left join users u on u.id = a.user_id and u.organization_id is not null
    group by w.monday order by w.monday`);
  return rows;
}

const funnel = (db: DbOrTx) =>
  one<Analytics["funnel"]>(
    db,
    sql`
    select count(*) as organizations,
      count(*) filter (where newest >= 1) as "withFirstRound",
      count(*) filter (where closed) as "withResults",
      count(*) filter (where tried) as "withExperiment",
      count(*) filter (where newest >= 2) as "withSecondRound"
    from organizations o
    cross join lateral (
      select coalesce(max(r.number), 0) as newest, coalesce(bool_or(r.closed_at is not null), false) as closed,
        exists (select 1 from runs where organization_id = o.id) as tried
      from rounds r where r.organization_id = o.id
    ) steps`,
  );

const outcomes = (db: DbOrTx) =>
  one<Analytics["outcomes"]>(
    db,
    sql`
    select count(*) filter (where outcome = 'worked') as worked,
      count(*) filter (where outcome = 'partly') as partly,
      count(*) filter (where outcome = 'not') as "not",
      count(*) filter (where status = 'stopped') as stopped
    from runs`,
  );

/** The newest results of every active organization that enough people answered. */
async function averageScores(db: DbOrTx): Promise<Analytics["scores"]> {
  const { rows } = await db.execute<{ results: RoundResults }>(sql`
    select distinct on (r.organization_id) r.results
    from rounds r join organizations o on o.id = r.organization_id
    where r.closed_at is not null and (r.results->>'respondents')::int >= ${MIN_RESPONDENTS}
      and ${isActive(today())}
    order by r.organization_id, r.number desc`);
  return peerAverage(rows.map((row) => scoresOf(row.results)));
}

const passkeyUse = (db: DbOrTx) =>
  one<Analytics["passkeys"]>(
    db,
    sql`
    select count(*) as members,
      count(*) filter (where exists (select 1 from passkeys p where p.user_id = u.id)) as "with"
    from users u where u.organization_id is not null and u.joined_at is not null`,
  );

async function engagement(db: DbOrTx): Promise<Analytics["engagement"]> {
  const day = today();
  const { rows } = await db.execute<Analytics["engagement"][number]>(sql`
    select * from (
      select o.id, o.name, count(*) as members,
        count(*) filter (where exists (
          select 1 from activity_days a
          where a.user_id = u.id and a.day > ${addDays(day, -ACTIVE_DAYS)}
        )) as active
      from organizations o join users u on u.organization_id = o.id and u.joined_at is not null
      where ${isActive(day)}
      group by o.id
    ) shares
    order by active::float8 / members, lower(name), id
    limit ${ENGAGEMENT_ROWS}`);
  return rows;
}

export async function analytics(db: DbOrTx, months: 3 | 6 | 12): Promise<Analytics> {
  const [byMonth, weeks, steps, results, scores, passkeys, byOrganization] = await Promise.all([
    monthly(db, lastMonths(months)),
    weekly(db, months === 3 ? 13 : 26),
    funnel(db),
    outcomes(db),
    averageScores(db),
    passkeyUse(db),
    engagement(db),
  ]);
  return {
    months: byMonth,
    weeks,
    funnel: steps,
    outcomes: results,
    scores,
    passkeys,
    engagement: byOrganization,
  };
}
