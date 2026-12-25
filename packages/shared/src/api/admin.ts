import { z } from "zod";
import type { Dimension, Locale, LocalizedText } from "../dimensions";
import { ADMIN_ROLES, MEMBER_ROLES, type AdminRole, type MemberRole } from "../roles";
import type { DimensionScores } from "../scoring";
import {
  dateSchema,
  dimensionSchema,
  emailSchema,
  idSchema,
  localeSchema,
  localizedSchema,
  nullableText,
  pageQuerySchema,
  type Page,
} from "./common";
import { EFFORTS, type Effort, type OrganizationState, type Run, type SupportMessage } from "./member";

/*
 * The admin API: /api/v1 on the admin app's own domain, with a session of its
 * own. Admins never see one person's answers: only who took part, and the
 * scores of closed rounds with at least MIN_RESPONDENTS respondents.
 */

// GET /api/auth/start?redirect=/path   sends the browser to the membership app to sign in
// GET /api/auth/callback?code&state    sets the admin session
// POST /api/auth/sign-out

// GET /me
export type AdminMe = {
  id: string;
  name: string;
  email: string;
  locale: Locale;
  role: AdminRole;
  appName: string;
  /** The membership app. */
  appUrl: string;
};
// PATCH /me
export const updateAdminMeSchema = z.object({ locale: localeSchema });

// ---- Dashboard

export type Kpi = {
  value: number;
  /** The same number 30 days ago; null when unknown. */
  previous: number | null;
};
// GET /dashboard
export type AdminDashboard = {
  organizations: Kpi;
  members: Kpi;
  /** Members who used the app in the last 30 days. */
  activeMembers: Kpi;
  runningExperiments: Kpi;
  inbox: { open: number; items: InboxItem[] };
  /** Members (who signed in at least once) at the end of each of the last 12 months, oldest first. */
  growth: { month: string; members: number; organizations: number }[];
  openRounds: {
    organization: { id: string; name: string };
    number: number;
    dueOn: string;
    respondents: number;
    invited: number;
  }[];
  recent: LogEntry[];
};

// ---- Inbox

export const INBOX_TYPES = [
  "message",
  "invitation_unanswered",
  "low_participation",
  "experiment_stuck",
  "membership_ending",
  "email_failed",
] as const;
export type InboxType = (typeof INBOX_TYPES)[number];
export const INBOX_STATUSES = ["open", "snoozed", "done"] as const;
export type InboxStatus = (typeof INBOX_STATUSES)[number];
export type InboxItem = {
  id: string;
  type: InboxType;
  status: InboxStatus;
  organization: { id: string; name: string } | null;
  /** The person it is about. */
  person: { id: string; name: string; email: string } | null;
  /** Details per type, to build the text:
   *  message: subject, excerpt · invitation_unanswered: days · low_participation: number, respondents, invited, dueOn
   *  experiment_stuck: titleDe, titleEn, reason ("stuck" | "overdue") · membership_ending: endsOn
   *  email_failed: kind, recipient, error */
  data: Record<string, string | number | null>;
  /** Where to act: a path in the admin app. */
  href: string;
  assignee: { id: string; name: string } | null;
  createdAt: string;
  snoozedUntil: string | null;
  doneAt: string | null;
  /** Null when it settled itself. */
  doneBy: string | null;
};
export const inboxQuerySchema = pageQuerySchema.extend({
  status: z.enum(INBOX_STATUSES).default("open"),
  type: z.enum(INBOX_TYPES).optional(),
  mine: z.stringbool().optional(),
});
// GET /inbox (oldest first when open, newest first when done)
export type Inbox = Page<InboxItem> & {
  counts: Record<InboxStatus, number>;
  /** Open items by type. */
  types: Partial<Record<InboxType, number>>;
};
// PATCH /inbox/:id: answers InboxItem
export const updateInboxSchema = z.union([
  z.object({ status: z.literal("open") }),
  z.object({ status: z.literal("done") }),
  z.object({ status: z.literal("snoozed"), until: dateSchema }),
  z.object({ assigneeId: idSchema.nullable() }),
]);
// GET /admins/names: every admin, to assign items
export type AdminNames = { admins: { id: string; name: string }[] };

// GET /support/:id
export type AdminThread = {
  id: string;
  subject: string;
  status: "open" | "closed";
  createdAt: string;
  person: { id: string; name: string; email: string } | null;
  organization: { id: string; name: string } | null;
  messages: SupportMessage[];
};
// POST /support/:id/messages (newMessageSchema): answers AdminThread, emails the person, settles the inbox item
// PATCH /support/:id
export const updateThreadSchema = z.object({ status: z.enum(["open", "closed"]) });

// ---- Organizations and members

export type OrganizationRow = {
  id: string;
  name: string;
  state: OrganizationState;
  members: number;
  /** Of these, never signed in. */
  invited: number;
  seats: number;
  membershipStart: string;
  membershipEnd: string | null;
  lastActiveOn: string | null;
  /** Newest round. */
  round: { number: number; status: "open" | "closed"; respondents: number; invited: number } | null;
};
export const organizationQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  state: z.enum(["active", "paused", "ended"]).optional(),
});
// GET /organizations: Page<OrganizationRow>, by name
const membership = {
  name: z.string().trim().min(1).max(150),
  seats: z.number().int().min(1).max(1000),
  membershipStart: dateSchema,
  /** The last day of the membership. */
  membershipEnd: dateSchema.nullable(),
  notes: nullableText(5000),
};
// POST /organizations: also invites the lead; answers OrganizationDetail; 409 "email_taken"
export const newOrganizationSchema = z.object({
  ...membership,
  lead: z.object({ name: z.string().trim().max(100).default(""), email: emailSchema, locale: localeSchema }),
});
// PATCH /organizations/:id: answers OrganizationDetail
export const updateOrganizationSchema = z.object({ ...membership, paused: z.boolean() }).partial();
// DELETE /organizations/:id (superadmin): deletes the organization, its people and answers
export const deleteOrganizationSchema = z.object({ confirmName: z.string() });

export type AdminRound = {
  id: string;
  number: number;
  status: "open" | "closed";
  openedAt: string;
  dueOn: string;
  closedAt: string | null;
  respondents: number;
  invited: number;
  /** Null while open, and below MIN_RESPONDENTS respondents. */
  scores: DimensionScores | null;
};
// GET /organizations/:id
export type OrganizationDetail = OrganizationRow & {
  paused: boolean;
  notes: string | null;
  createdAt: string;
  people: MemberRow[];
  /** Newest first. */
  rounds: AdminRound[];
  focus: Dimension[];
  runs: (Run & { lastNote: string | null; learning: string | null })[];
  threads: { id: string; subject: string; status: "open" | "closed"; updatedAt: string }[];
};
// POST /organizations/:id/members: invites; answers OrganizationDetail; 409 "no_seats", "email_taken"
export const adminInviteSchema = z.object({
  name: z.string().trim().max(100).default(""),
  email: emailSchema,
  role: z.enum(MEMBER_ROLES),
  locale: localeSchema,
});

export type MemberRow = {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  status: "invited" | "active";
  organization: { id: string; name: string };
  invitedAt: string;
  lastActiveOn: string | null;
  /** Whether they submitted the newest round; null without one. Never what they answered. */
  answered: boolean | null;
};
export const memberQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  organizationId: idSchema.optional(),
  status: z.enum(["invited", "active"]).optional(),
  role: z.enum(MEMBER_ROLES).optional(),
});
// GET /members: Page<MemberRow>, by name
// PATCH /members/:id: answers MemberRow; 409 "last_lead"
export const updateMemberSchema = z
  .object({ name: z.string().trim().max(100), role: z.enum(MEMBER_ROLES) })
  .partial();
// POST /members/:id/resend
// DELETE /members/:id: deletes the account and its answers; 409 "last_lead"

// ---- Analytics

export const analyticsQuerySchema = z.object({
  months: z.coerce
    .number()
    .pipe(z.union([z.literal(3), z.literal(6), z.literal(12)]))
    .default(6),
});
// GET /analytics?months=6
export type Analytics = {
  /** End of each month, oldest first; "YYYY-MM". */
  months: {
    month: string;
    members: number;
    organizations: number;
    /** Members who used the app in that month. */
    active: number;
    experimentsStarted: number;
    experimentsFinished: number;
    /** Of the rounds that closed in that month; null without one. */
    participation: number | null;
  }[];
  /** Members who used the app per week (Monday, YYYY-MM-DD), oldest first; at most 26. */
  weeks: { week: string; active: number }[];
  funnel: {
    organizations: number;
    withFirstRound: number;
    withResults: number;
    withExperiment: number;
    withSecondRound: number;
  };
  outcomes: { worked: number; partly: number; not: number; stopped: number };
  /** Average of all organizations' newest scores; null values below MIN_PEERS. */
  scores: DimensionScores;
  passkeys: { members: number; with: number };
  /** Active organizations by share of members active in the last 30 days, lowest first; at most 50. */
  engagement: { id: string; name: string; members: number; active: number }[];
};

// ---- Log

export const LOG_CATEGORIES = ["admin", "member", "security", "system"] as const;
export type LogCategory = (typeof LOG_CATEGORIES)[number];
export type LogEntry = {
  id: string;
  at: string;
  category: LogCategory;
  /** e.g. "organization.created"; the admin app translates it. */
  action: string;
  /** Who did it; null for the app itself. */
  actor: string | null;
  organization: { id: string; name: string } | null;
  /** What it was about, e.g. a person's name. Never answers or message texts. */
  subject: string | null;
};
export const logQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  category: z.enum(LOG_CATEGORIES).optional(),
  organizationId: idSchema.optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
});
// GET /log (superadmin): Page<LogEntry>, newest first

// ---- Content

export type AdminStatement = {
  id: string;
  dimension: Dimension;
  text: LocalizedText;
  active: boolean;
  position: number;
  /** Rounds that asked it. A used statement can be switched off, not deleted. */
  uses: number;
};
// GET /content/statements
export type StatementList = { statements: AdminStatement[] };
// POST /content/statements, PUT /content/statements/:id, DELETE (409 "in_use"): answer StatementList.
// Rounds keep the texts they opened with.
export const statementSchema = z.object({
  dimension: dimensionSchema,
  text: localizedSchema(300),
  active: z.boolean(),
});
// PUT /content/statements/order: ids of one dimension in their new order; answers StatementList
export const statementOrderSchema = z.object({ dimension: dimensionSchema, ids: z.array(idSchema).max(50) });

export type AdminExperiment = ExperimentInput & { id: string; uses: number };
export const experimentSchema = z.object({
  dimension: dimensionSchema,
  title: localizedSchema(150),
  summary: localizedSchema(400),
  goal: localizedSchema(600),
  steps: z.array(localizedSchema(600)).min(1).max(15),
  success: localizedSchema(600),
  effort: z.enum(EFFORTS),
  weeks: z.number().int().min(1).max(26),
  published: z.boolean(),
});
export type ExperimentInput = z.infer<typeof experimentSchema>;
// GET /content/experiments
export type AdminExperimentList = { experiments: AdminExperiment[] };
// POST /content/experiments, PUT /content/experiments/:id: answer AdminExperiment; DELETE: 409 "in_use"
export type { Effort };

// ---- Settings and admins (superadmin)

// GET, PUT /settings
export const settingsSchema = z.object({
  /** Months from one round's opening to the next. */
  roundEveryMonths: z.number().int().min(1).max(12),
  /** Days to answer. */
  roundDays: z.number().int().min(3).max(60),
});
export type Settings = z.infer<typeof settingsSchema>;

export type AdminRow = {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  passkeys: number;
  lastSignInAt: string | null;
};
// GET /admins
export type AdminList = { admins: AdminRow[] };
// POST /admins: a new person or an existing member; answers AdminList
export const newAdminSchema = z.object({
  name: z.string().trim().max(100).default(""),
  email: emailSchema,
  role: z.enum(ADMIN_ROLES),
  locale: localeSchema,
});
// PATCH /admins/:id: answers AdminList; 409 "last_superadmin"
export const updateAdminSchema = z.object({ role: z.enum(ADMIN_ROLES) });
// DELETE /admins/:id: ends admin access (an account without an organization is deleted); 409 "last_superadmin"
