import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Dimension, LocalizedText } from "@membership/shared/dimensions";
import type { RoundResults } from "@membership/shared/scoring";
import type { CheckInState, Effort, RunOutcome, RunStatus, Statement } from "@membership/shared/api/member";
import type { InboxStatus, InboxType, LogCategory } from "@membership/shared/api/admin";
import { users } from "./auth";

const at = (name: string) => timestamp(name, { withTimezone: true });

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  seats: integer("seats").notNull(),
  membershipStart: date("membership_start").notNull(),
  /** The last day; null: open-ended. */
  membershipEnd: date("membership_end"),
  paused: boolean("paused").notNull().default(false),
  /** Internal notes of the admins. Never sent to members. */
  notes: text("notes"),
  /** Dimensions to improve until the next round. */
  focus: jsonb("focus").$type<Dimension[]>().notNull().default([]),
  createdAt: at("created_at").notNull().defaultNow(),
});

/** The questionnaire's statements. A round keeps a copy of those it opened with. */
export const statements = pgTable("statements", {
  id: uuid("id").primaryKey().defaultRandom(),
  dimension: text("dimension").$type<Dimension>().notNull(),
  text: jsonb("text").$type<LocalizedText>().notNull(),
  active: boolean("active").notNull().default(true),
  position: integer("position").notNull(),
});

/** One run of the questionnaire in one organization. */
export const rounds = pgTable(
  "rounds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    statements: jsonb("statements").$type<Statement[]>().notNull(),
    openedAt: at("opened_at").notNull().defaultNow(),
    dueOn: date("due_on").notNull(),
    remindedAt: at("reminded_at"),
    closedAt: at("closed_at"),
    /** People asked, fixed when the round closes. */
    invited: integer("invited"),
    /** Fixed when the round closes, so results outlive the people who gave them. */
    results: jsonb("results").$type<RoundResults>(),
  },
  (table) => [
    uniqueIndex("idx_rounds_number").on(table.organizationId, table.number),
    uniqueIndex("idx_rounds_one_open")
      .on(table.organizationId)
      .where(sql`${table.closedAt} is null`),
    check("rounds_closed_results", sql`(${table.closedAt} is null) = (${table.results} is null)`),
  ],
);

export const submissions = pgTable(
  "submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roundId: uuid("round_id")
      .notNull()
      .references(() => rounds.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    submittedAt: at("submitted_at"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("idx_submissions_person").on(table.roundId, table.userId)],
);

/** One person's answers. Only that person ever reads them; the admin API never touches this table. */
export const answers = pgTable(
  "answers",
  {
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    /** A statement of the round's copy. */
    statementId: uuid("statement_id").notNull(),
    /** 1 to 5; null: don't know. */
    value: smallint("value"),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.submissionId, table.statementId] }),
    check("answers_value", sql`${table.value} between 1 and 5`),
  ],
);

export const experiments = pgTable("experiments", {
  id: uuid("id").primaryKey().defaultRandom(),
  dimension: text("dimension").$type<Dimension>().notNull(),
  title: jsonb("title").$type<LocalizedText>().notNull(),
  summary: jsonb("summary").$type<LocalizedText>().notNull(),
  goal: jsonb("goal").$type<LocalizedText>().notNull(),
  steps: jsonb("steps").$type<LocalizedText[]>().notNull(),
  success: jsonb("success").$type<LocalizedText>().notNull(),
  effort: text("effort").$type<Effort>().notNull(),
  weeks: integer("weeks").notNull(),
  published: boolean("published").notNull().default(false),
  createdAt: at("created_at").notNull().defaultNow(),
});

/** An organization trying an experiment. */
export const runs = pgTable(
  "runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    experimentId: uuid("experiment_id")
      .notNull()
      .references(() => experiments.id, { onDelete: "restrict" }),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    status: text("status").$type<RunStatus>().notNull().default("running"),
    startedOn: date("started_on").notNull(),
    checkInEveryDays: integer("check_in_every_days").notNull(),
    /** Null once finished. */
    nextCheckInOn: date("next_check_in_on"),
    /** The check-in day the owner was last reminded of. */
    remindedFor: date("reminded_for"),
    goal: text("goal"),
    /** The experiment's steps when it started, so that later edits do not mix up which are done. */
    steps: jsonb("steps").$type<LocalizedText[]>().notNull(),
    stepsDone: jsonb("steps_done").$type<number[]>().notNull().default([]),
    outcome: text("outcome").$type<RunOutcome>(),
    learning: text("learning"),
    finishedAt: at("finished_at"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_runs_organization").on(table.organizationId),
    index("idx_runs_experiment").on(table.experimentId),
  ],
);

export const checkIns = pgTable(
  "check_ins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    state: text("state").$type<CheckInState>().notNull(),
    note: text("note"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (table) => [index("idx_check_ins_run").on(table.runId)],
);

/** Messages between a member and the Meldgrove team. */
export const supportThreads = pgTable(
  "support_threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subject: text("subject").notNull(),
    status: text("status").$type<"open" | "closed">().notNull().default("open"),
    /** When the member last opened it. */
    readAt: at("read_at").notNull().defaultNow(),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_support_threads_user").on(table.userId)],
);

export const supportMessages = pgTable(
  "support_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => supportThreads.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    /** Kept, so a message stays readable after the person left. */
    authorName: text("author_name").notNull(),
    fromAdmin: boolean("from_admin").notNull(),
    body: text("body").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (table) => [index("idx_support_messages_thread").on(table.threadId)],
);

/** What needs an admin. The worker finds and settles items (modules/admin/inbox); admins finish or snooze them. */
export const inboxItems = pgTable(
  "inbox_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: text("type").$type<InboxType>().notNull(),
    /** One item per occurrence, e.g. `low_participation:<round id>`. */
    key: text("key").notNull().unique(),
    status: text("status").$type<InboxStatus>().notNull().default("open"),
    organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    data: jsonb("data").$type<Record<string, string | number | null>>().notNull().default({}),
    href: text("href").notNull(),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    snoozedUntil: date("snoozed_until"),
    doneAt: at("done_at"),
    /** Null when it settled itself. */
    doneBy: text("done_by"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (table) => [index("idx_inbox_status").on(table.status, table.createdAt)],
);

/** Emails to send and sent. The worker sends them and then clears the text. */
export const emails = pgTable(
  "emails",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** sign_in_code, invitation, round_opened, round_reminder, results_ready, check_in, support_reply, admin_invitation */
    kind: text("kind").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    recipient: text("recipient").notNull(),
    subject: text("subject").notNull(),
    text: text("text").notNull(),
    html: text("html").notNull(),
    status: text("status").$type<"queued" | "sent" | "failed">().notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: at("next_attempt_at").notNull().defaultNow(),
    /** Useless after this moment (sign-in codes): not sent any more. */
    expiresAt: at("expires_at"),
    lastError: text("last_error"),
    sentAt: at("sent_at"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_emails_due")
      .on(table.nextAttemptAt)
      .where(sql`${table.status} = 'queued'`),
  ],
);

/** Who did what. Append-only; holds names, never answers or message texts. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: at("at").notNull().defaultNow(),
    category: text("category").$type<LogCategory>().notNull(),
    action: text("action").notNull(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorName: text("actor_name"),
    organizationId: uuid("organization_id"),
    organizationName: text("organization_name"),
    subject: text("subject"),
  },
  (table) => [index("idx_audit_at").on(table.at), index("idx_audit_organization").on(table.organizationId)],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedAt: at("updated_at").notNull().defaultNow(),
});
