import { randomUUID } from "node:crypto";
import { desc, eq, isNotNull } from "drizzle-orm";
import { DIMENSIONS } from "@membership/shared/dimensions";
import type { Statement } from "@membership/shared/api/member";
import type { LogAction } from "@membership/shared/log-actions";
import { computeResults, type ScoredAnswer } from "@membership/shared/scoring";
import { config } from "../config";
import { ensureDefaults } from "../content/defaults";
import { addDays, addMonths, today } from "../core/dates";
import { DEFAULT_SETTINGS } from "../core/settings";
import { getDb, type Tx } from "../db/client";
import {
  activityDays,
  answers,
  auditLog,
  checkIns,
  emails,
  experiments,
  inboxItems,
  organizations,
  passkeys,
  rounds,
  runs,
  statements,
  submissions,
  supportMessages,
  supportThreads,
  users,
} from "../db/schema";
import { refreshInbox } from "../services/inbox";
import {
  DEMO_ADMINS,
  DEMO_EMAILS,
  DEMO_ORGANIZATIONS,
  type DemoOrganization,
  type DemoRun,
  type DemoThread,
} from "./demo-data";

const ACTIVITY_DAYS = 365;
const HOUR = 3_600_000;

type User = typeof users.$inferSelect;
type LogRow = typeof auditLog.$inferInsert & { at: Date; action: LogAction };
type Organization = { id: string; name: string };
type Context = {
  tx: Tx;
  /** 0 to 1, the same sequence every time. */
  random: () => number;
  log: LogRow[];
  statements: Statement[];
  experiments: Map<string, typeof experiments.$inferSelect>;
  admins: User[];
};

/** Fills an empty development database with invented organizations, people and answers. */
export async function createDemo(): Promise<void> {
  const { NODE_ENV, APP_URL, ADMIN_URL } = config();
  if (NODE_ENV === "production") throw new Error("The demo data is for development, not for production");
  if ((await getDb().$count(organizations)) > 0)
    throw new Error("The database already has organizations. The demo data needs an empty one.");
  await ensureDefaults();
  await getDb().transaction(async (tx) => {
    const context: Context = {
      tx,
      random: seededRandom(20_261),
      log: [],
      statements: await activeStatements(tx),
      experiments: new Map(
        (await tx.select().from(experiments)).map((experiment) => [experiment.title.de, experiment]),
      ),
      admins: await tx
        .insert(users)
        .values(DEMO_ADMINS.map((admin) => ({ ...admin, emailVerified: true, joinedAt: new Date() })))
        .returning(),
    };
    for (const definition of DEMO_ORGANIZATIONS) await addOrganization(context, definition);
    await addFailedEmail(context);
    context.log.sort((a, b) => a.at.getTime() - b.at.getTime());
    await tx.insert(auditLog).values(context.log);
  });
  await refreshInbox();
  await arrangeInbox();

  process.stdout
    .write(`Demo data is ready. Sign in with a code by email (http://localhost:8055 shows every email).

  lead@example.org        leads "Beispielwerk e. V."   ${APP_URL}
  member@example.org      member of the same           ${APP_URL}
  admin@example.org       admin                        ${ADMIN_URL}
  superadmin@example.org  superadmin                   ${ADMIN_URL}
`);
}

/** Mulberry32: small, and good enough for invented answers. */
function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** A moment during working hours of a day, never in the future. */
function during(day: string, random: () => number): Date {
  const time = Date.parse(`${day}T07:00:00Z`) + random() * 9 * HOUR;
  return new Date(Math.min(time, Date.now() - 60_000));
}

const daysAgo = (days: number) => addDays(today(), -days);

function emailOf(name: string) {
  const plain = name
    .toLowerCase()
    .replace(/[äöüß]/g, (letter) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[letter]!)
    .replace(/ /g, ".");
  return DEMO_EMAILS[name] ?? `${plain}@example.org`;
}

async function activeStatements(tx: Tx): Promise<Statement[]> {
  const rows = await tx.select().from(statements).orderBy(statements.position);
  return DIMENSIONS.flatMap((dimension) =>
    rows
      .filter((row) => row.active && row.dimension === dimension)
      .map((row) => ({ id: row.id, dimension, text: row.text })),
  );
}

async function addOrganization(context: Context, definition: DemoOrganization) {
  const { tx, random, log, admins } = context;
  const count = definition.closedRounds.length + (definition.openRound ? 1 : 0);
  const newest = daysAgo(definition.lastRoundDaysAgo ?? 0);
  const openings = Array.from({ length: count }, (_, index) =>
    addMonths(newest, (index + 1 - count) * DEFAULT_SETTINGS.roundEveryMonths),
  );
  const start = openings[0] ? addDays(openings[0], -16) : daysAgo(definition.createdDaysAgo ?? 0);
  const createdAt = during(start, random);
  const [organization] = await tx
    .insert(organizations)
    .values({
      name: definition.name,
      seats: definition.seats,
      membershipStart: start,
      membershipEnd: definition.endsInDays === undefined ? null : daysAgo(-definition.endsInDays),
      paused: definition.paused ?? false,
      notes: definition.notes ?? null,
      focus: definition.focus ?? [],
      createdAt,
    })
    .returning();
  const by = { actorId: admins[0]!.id, actorName: admins[0]!.name, category: "admin" as const };
  const about = { organizationId: organization!.id, organizationName: organization!.name };
  log.push({ ...by, ...about, at: createdAt, action: "organization.created", subject: definition.name });

  const people = await addPeople(context, organization!, definition, start);
  await addRounds(context, organization!, definition, openings, people);
  for (const run of definition.runs ?? []) await addRun(context, organization!, people, run);
  for (const thread of definition.threads ?? []) await addThread(context, organization!, people, thread);
  if (definition.focus)
    log.push({
      ...about,
      at: during(addDays(newest, definition.openRound ? -20 : 23), random),
      category: "member",
      action: "focus.changed",
      actorId: people[0]!.id,
      actorName: people[0]!.name,
      subject: definition.focus.join(", "),
    });
  if (definition.paused)
    log.push({ ...by, ...about, at: during(daysAgo(26), random), action: "organization.paused" });
}

async function addPeople(
  { tx, random, log, admins }: Context,
  organization: Organization,
  definition: DemoOrganization,
  start: string,
): Promise<User[]> {
  const about = { organizationId: organization.id, organizationName: organization.name };
  const rows: (typeof users.$inferInsert & { invitedAt: Date })[] = definition.people.map((name, index) => {
    // The first five come in the first days, the others three months later.
    const invitedOn = addDays(start, index === 0 ? 0 : index < 5 ? 1 + index : 95 + index);
    return {
      name,
      email: emailOf(name),
      invitedAt: during(invitedOn, random),
      joinedAt: during(addDays(invitedOn, 1 + Math.floor(random() * 4)), random),
      emailVerified: true,
      locale: index % 6 === 5 ? "en" : "de",
    };
  });
  for (const { name, daysAgo: days } of definition.invited ?? [])
    rows.push({ name, email: emailOf(name), invitedAt: during(daysAgo(days), random) });

  const activity = rows.map((row) => {
    if (!row.joinedAt) return [];
    const eagerness = definition.paused ? 0.03 : 0.08 + random() * 0.25;
    const joined = today(row.joinedAt);
    return Array.from({ length: ACTIVITY_DAYS }, (_, days) => daysAgo(days)).filter((day) => {
      const weekend = [0, 6].includes(new Date(day).getUTCDay());
      const quiet = definition.paused && day > daysAgo(35);
      return random() < (weekend ? eagerness / 6 : eagerness) && day >= joined && !quiet;
    });
  });
  const people = await tx
    .insert(users)
    .values(
      rows.map((row, index) => ({
        ...row,
        organizationId: organization.id,
        role: index === 0 ? ("lead" as const) : ("member" as const),
        createdAt: row.invitedAt,
        lastSignInAt: activity[index]![0] ? during(activity[index]![0], random) : row.joinedAt,
      })),
    )
    .returning();

  const days = people.flatMap((person, index) => activity[index]!.map((day) => ({ userId: person.id, day })));
  if (days.length > 0) await tx.insert(activityDays).values(days);

  // The accounts to sign in with stay without a passkey, so that everyone can add their own.
  const withPasskey = people.filter(
    (person) => person.joinedAt && !Object.values(DEMO_EMAILS).includes(person.email) && random() < 0.45,
  );
  if (withPasskey.length > 0)
    await tx.insert(passkeys).values(
      withPasskey.map((person) => ({
        userId: person.id,
        name: "Demo",
        publicKey: "demo",
        credentialID: `demo-${person.id}`,
        counter: 0,
        deviceType: "multiDevice",
        backedUp: true,
        createdAt: person.joinedAt,
      })),
    );

  for (const [index, person] of people.entries()) {
    const inviter = index === 0 ? admins[0]! : people[0]!;
    log.push({
      ...about,
      at: new Date(person.invitedAt.getTime() + 1000),
      category: index === 0 ? "admin" : "member",
      action: "member.invited",
      actorId: inviter.id,
      actorName: inviter.name,
      subject: person.email,
    });
    const own = { ...about, actorId: person.id, actorName: person.name };
    if (person.joinedAt)
      log.push({ ...own, at: person.joinedAt, category: "member", action: "member.joined" });
    if (person.lastSignInAt)
      log.push({ ...own, at: person.lastSignInAt, category: "security", action: "sign_in.email" });
  }
  return people;
}

async function addRounds(
  { tx, random, log, statements: asked }: Context,
  organization: Organization,
  definition: DemoOrganization,
  openings: string[],
  people: User[],
) {
  const about = { organizationId: organization.id, organizationName: organization.name };
  const personal = new Map(people.map((person) => [person.id, (random() - 0.5) * 1.1]));
  const perStatement = new Map(asked.map((statement) => [statement.id, (random() - 0.5) * 0.9]));
  const answer = (person: User, statement: Statement, index: number): ScoredAnswer => {
    const { level, rise, strong, weak } = definition;
    const area = strong.includes(statement.dimension) ? 0.5 : weak.includes(statement.dimension) ? -0.6 : 0;
    const usual = level + rise * index + area + personal.get(person.id)! + perStatement.get(statement.id)!;
    const value = Math.min(5, Math.max(1, Math.round(usual + (random() - 0.5) * 1.4)));
    return {
      statementId: statement.id,
      dimension: statement.dimension,
      value: random() < 0.05 ? null : value,
    };
  };

  for (const [index, opening] of openings.entries()) {
    const open = index === definition.closedRounds.length;
    const dueOn = addDays(opening, DEFAULT_SETTINGS.roundDays);
    const openedAt = during(opening, random);
    const closedAt = open ? null : new Date(Date.parse(`${dueOn}T23:00:00Z`));
    const asked_ = people.filter((person) => person.invitedAt < (closedAt ?? new Date()));
    const here = asked_.filter((person) => person.joinedAt && today(person.joinedAt) < dueOn);
    const submitted = open
      ? definition.openRound!.submitted.map((position) => people[position]!)
      : here.slice(0, definition.closedRounds[index]);
    const drafts = open ? definition.openRound!.draft.map((position) => people[position]!) : [];

    const given = [...submitted, ...drafts].map((person) => {
      const latest = open ? Math.floor((Date.now() - openedAt.getTime()) / 86_400_000) : 18;
      const at = during(addDays(opening, 1 + Math.floor(random() * (latest - 1))), random);
      const done = submitted.includes(person);
      return {
        id: randomUUID(),
        person,
        at,
        done,
        answers: (done ? asked : asked.slice(0, 11)).map((statement) => answer(person, statement, index)),
      };
    });
    const [round] = await tx
      .insert(rounds)
      .values({
        organizationId: organization.id,
        number: index + 1,
        statements: asked,
        openedAt,
        dueOn,
        closedAt,
        remindedAt: open ? null : during(addDays(dueOn, -3), random),
        invited: open ? null : asked_.length,
        results: open
          ? null
          : computeResults(
              given.flatMap((row) => row.answers),
              given.length,
            ),
      })
      .returning();
    await tx.insert(submissions).values(
      given.map(({ id, person, at, done }) => ({
        id,
        roundId: round!.id,
        userId: person.id,
        createdAt: at,
        submittedAt: done ? at : null,
      })),
    );
    await tx.insert(answers).values(
      given.flatMap((row) =>
        row.answers.map(({ statementId, value }) => ({
          submissionId: row.id,
          statementId,
          value,
          updatedAt: row.at,
        })),
      ),
    );

    const subject = `#${index + 1}`;
    // The lead opens the first round, the app the others.
    const lead =
      index === 0 ? { actorId: people[0]!.id, actorName: people[0]!.name, category: "member" as const } : {};
    log.push({ ...about, category: "system", ...lead, at: openedAt, action: "round.opened", subject });
    if (closedAt) log.push({ ...about, at: closedAt, category: "system", action: "round.closed", subject });
    for (const { person, at } of given.filter((row) => row.done))
      log.push({
        ...about,
        at,
        category: "member",
        action: "answers.submitted",
        actorId: person.id,
        actorName: person.name,
        subject,
      });
  }
}

async function addRun(
  { tx, random, log, experiments: byTitle }: Context,
  organization: Organization,
  people: User[],
  run: DemoRun,
) {
  const owner = people[run.owner]!;
  const finished = "finishedDaysAgo" in run;
  // Check-ins count back from the next one, or from the end.
  const anchor = finished ? daysAgo(run.finishedDaysAgo) : daysAgo(-run.nextCheckInIn);
  const experiment = byTitle.get(run.experiment)!;
  const startedOn = addDays(anchor, -run.every * (run.checkIns.length + 1));
  const finishedAt = finished ? during(anchor, random) : null;
  const createdAt = during(startedOn, random);
  const [row] = await tx
    .insert(runs)
    .values({
      organizationId: organization.id,
      experimentId: experiment.id,
      steps: experiment.steps,
      ownerId: owner.id,
      status: !finished ? "running" : run.outcome ? "done" : "stopped",
      startedOn,
      checkInEveryDays: run.every,
      nextCheckInOn: finished ? null : anchor,
      // Already reminded, so the worker sends no email for the past.
      remindedFor: finished || anchor > today() ? null : anchor,
      goal: run.goal ?? null,
      stepsDone: Array.from({ length: finished ? 3 : run.steps }, (_, index) => index),
      outcome: finished ? run.outcome : null,
      learning: finished ? run.learning : null,
      finishedAt,
      createdAt,
    })
    .returning();
  await tx.insert(checkIns).values(
    run.checkIns.map(([state, note], index) => ({
      runId: row!.id,
      authorId: owner.id,
      state,
      note,
      createdAt: during(addDays(startedOn, run.every * (index + 1)), random),
    })),
  );
  const entry = {
    organizationId: organization.id,
    organizationName: organization.name,
    category: "member" as const,
    actorId: owner.id,
    actorName: owner.name,
    subject: run.experiment,
  };
  log.push({ ...entry, at: createdAt, action: "experiment.started" });
  if (finishedAt) log.push({ ...entry, at: finishedAt, action: "experiment.finished" });
}

async function addThread(
  { tx, log, admins }: Context,
  organization: Organization,
  people: User[],
  thread: DemoThread,
) {
  const person = people[thread.person]!;
  const at = (hours: number) => new Date(Date.now() - hours * HOUR);
  const first = at(thread.messages[0]!.hoursAgo);
  const last = at(thread.messages.at(-1)!.hoursAgo);
  const [row] = await tx
    .insert(supportThreads)
    .values({
      userId: person.id,
      subject: thread.subject,
      status: thread.closed ? "closed" : "open",
      readAt: thread.unread ? first : new Date(),
      createdAt: first,
      updatedAt: last,
    })
    .returning();
  await tx.insert(supportMessages).values(
    thread.messages.map((message) => {
      const author = message.from === "admin" ? admins[0]! : person;
      return {
        threadId: row!.id,
        authorId: author.id,
        authorName: author.name,
        fromAdmin: message.from === "admin",
        body: message.body,
        createdAt: at(message.hoursAgo),
      };
    }),
  );
  for (const message of thread.messages) {
    const fromAdmin = message.from === "admin";
    const author = fromAdmin ? admins[0]! : person;
    log.push({
      organizationId: organization.id,
      organizationName: organization.name,
      at: at(message.hoursAgo),
      category: fromAdmin ? "admin" : "member",
      action: fromAdmin ? "support.replied" : "support.message_sent",
      actorId: author.id,
      actorName: author.name,
    });
  }
}

/** The invitation that Greta did not get. */
async function addFailedEmail({ tx, random }: Context) {
  const recipient = emailOf("Greta Haselnuss");
  const [person] = await tx.select().from(users).where(eq(users.email, recipient));
  await tx.insert(emails).values({
    kind: "invitation",
    userId: person!.id,
    recipient,
    subject: "Einladung",
    text: "",
    html: "",
    status: "failed",
    attempts: 1,
    lastError: "550 5.1.1 Mailbox unavailable",
    createdAt: during(daysAgo(12), random),
  });
}

/** Spreads the items over the last days, and shows something in every view of the inbox. */
async function arrangeInbox() {
  const db = getDb();
  const [admin] = await db.select().from(users).where(eq(users.email, DEMO_ADMINS[0].email));
  const items = await db.select().from(inboxItems).orderBy(inboxItems.key);
  for (const [index, item] of items.entries())
    await db
      .update(inboxItems)
      .set({
        createdAt: new Date(Date.now() - (index + 1) * 7 * HOUR),
        assigneeId: index % 3 === 0 ? admin!.id : null,
        ...(item.type === "membership_ending" ? { status: "snoozed", snoozedUntil: daysAgo(-10) } : {}),
      })
      .where(eq(inboxItems.id, item.id));

  const [thread] = await db
    .select({ thread: supportThreads, organizationId: users.organizationId })
    .from(supportThreads)
    .innerJoin(users, eq(users.id, supportThreads.userId))
    .where(eq(supportThreads.status, "closed"));
  const [round] = await db
    .select()
    .from(rounds)
    .where(isNotNull(rounds.closedAt))
    .orderBy(desc(rounds.closedAt));
  await db.insert(inboxItems).values([
    {
      type: "message",
      key: "message:demo",
      status: "done",
      organizationId: thread!.organizationId,
      userId: thread!.thread.userId,
      data: { subject: thread!.thread.subject, excerpt: "Das hilft uns weiter, vielen Dank!" },
      href: `/support/${thread!.thread.id}`,
      createdAt: thread!.thread.updatedAt,
      doneAt: new Date(thread!.thread.updatedAt.getTime() + 3 * HOUR),
      doneBy: admin!.name,
    },
    {
      type: "low_participation",
      key: `low_participation:${round!.id}`,
      status: "done",
      organizationId: round!.organizationId,
      data: { number: round!.number, respondents: 2, invited: round!.invited, dueOn: round!.dueOn },
      href: `/organizations/${round!.organizationId}`,
      createdAt: new Date(round!.closedAt!.getTime() - 5 * 24 * HOUR),
      doneAt: new Date(round!.closedAt!.getTime() - 2 * 24 * HOUR),
    },
  ]);
}
