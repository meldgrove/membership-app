import { z } from "zod";
import type { Dimension, Locale, LocalizedText } from "../dimensions";
import { MEMBER_ROLES, type AdminRole, type MemberRole } from "../roles";
import type { DimensionResult, DimensionScores, StatementResult } from "../scoring";
import { MAX_FOCUS } from "../scoring";
import { dimensionSchema, emailSchema, idSchema, localeSchema, nullableText } from "./common";

/*
 * The members' API: /api/v1 on the membership app's own domain. Every route
 * answers only for the signed-in person's organization. Dates with a time are
 * ISO strings, calendar dates YYYY-MM-DD.
 */

export type OrganizationState = "active" | "paused" | "ended";

// GET /config (no sign-in needed)
export type AppConfig = { appName: string; adminUrl: string };

// GET /me
export type Me = {
  id: string;
  name: string;
  email: string;
  locale: Locale;
  emailReminders: boolean;
  adminRole: AdminRole | null;
  /** How this session began. The admin app needs a passkey. */
  signedInWith: "email" | "passkey";
  passkeys: number;
  /** Null for admins without an organization. */
  organization: {
    id: string;
    name: string;
    role: MemberRole;
    /** Only "active" may change anything; otherwise the app is read-only. */
    state: OrganizationState;
    membershipEnd: string | null;
  } | null;
};
// PATCH /me
export const updateMeSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    locale: localeSchema,
    emailReminders: z.boolean(),
  })
  .partial();

// POST /admin-handoff: the way into the admin app (docs/architecture.md#signing-in).
// 403 "passkey_required" unless this session began with a passkey in the last ten minutes.
export const adminHandoffSchema = z.object({ state: z.string().regex(/^[\w-]{20,100}$/) });
export type AdminHandoff = { url: string };

// ---- Rounds and the questionnaire

export type RoundSummary = {
  id: string;
  number: number;
  status: "open" | "closed";
  openedAt: string;
  /** The last day to answer. */
  dueOn: string;
  closedAt: string | null;
  /** People who submitted, and people who were asked. */
  respondents: number;
  invited: number;
  /** Whether the signed-in person submitted. */
  mine: "none" | "draft" | "submitted";
};
// GET /rounds: newest first
export type RoundList = {
  rounds: RoundSummary[];
  /** When the next round opens by itself; null while one is open, before the first and with too few people. */
  nextRoundOn: string | null;
  /** Everyone in the organization, invited people included. A round needs MIN_RESPONDENTS. */
  people: number;
};
// POST /rounds (lead): opens a round, answers RoundSummary; 409 "round_open" while one is open,
// "too_few_people" below MIN_RESPONDENTS people
// POST /rounds/:id/close (lead): closes it early; 409 "too_few_answers" below MIN_RESPONDENTS

export type Statement = { id: string; dimension: Dimension; text: LocalizedText };
// GET /rounds/:id/questionnaire (my own answers only)
export type Questionnaire = {
  round: RoundSummary;
  statements: Statement[];
  /** By statement id: 1 to 5, or null for "don't know". Statements not answered yet are missing. */
  answers: Record<string, number | null>;
  submittedAt: string | null;
};
// PUT /rounds/:id/answers: saves one answer; 409 "round_closed" or "already_submitted"
export const saveAnswerSchema = z.object({
  statementId: idSchema,
  value: z.number().int().min(1).max(5).nullable(),
});
export type SavedAnswer = { answered: number; savedAt: string };
// POST /rounds/:id/submit: 422 when statements are missing. Closes the round once everyone submitted, at least MIN_RESPONDENTS.
export type SubmitResult = { round: RoundSummary };

// ---- Results

export type ClosedRound = {
  id: string;
  number: number;
  closedAt: string;
  respondents: number;
  invited: number;
  scores: DimensionScores;
};
// GET /results
export type Results = {
  /** Closed rounds, oldest first. */
  rounds: ClosedRound[];
  /** The average of other organizations; null values below MIN_PEERS. */
  peers: DimensionScores;
  /** What I answered in the newest closed round; null if I did not take part. */
  mine: DimensionScores | null;
  /** The dimensions the organization wants to improve until the next round. */
  focus: Dimension[];
};
// GET /results/dimensions/:dimension?round=<id> (default: newest closed round)
export type DimensionDetail = {
  dimension: Dimension;
  round: ClosedRound;
  result: DimensionResult;
  peers: number | null;
  mine: number | null;
  history: { number: number; closedAt: string; score: number | null }[];
  statements: {
    id: string;
    text: LocalizedText;
    /** Null below MIN_RESPONDENTS respondents. */
    result: StatementResult | null;
    /** The same statement in the round before. */
    previous: number | null;
    disagreement: boolean;
    /** My own answer; undefined when I did not take part. */
    mine?: number | null;
  }[];
  suggestions: ExperimentCard[];
};
// PUT /results/focus (lead): answers Results
export const focusSchema = z.object({
  dimensions: z
    .array(dimensionSchema)
    .max(MAX_FOCUS)
    .refine((list) => new Set(list).size === list.length),
});
// GET /results/report.pdf?locale=de  the management report (404 before the first closed round)
// GET /results/export.csv            scores per round and dimension

// ---- Experiments

export const RUN_STATUSES = ["running", "done", "stopped"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];
export const RUN_OUTCOMES = ["worked", "partly", "not"] as const;
export type RunOutcome = (typeof RUN_OUTCOMES)[number];
export const CHECK_IN_STATES = ["on_track", "difficult", "stuck"] as const;
export type CheckInState = (typeof CHECK_IN_STATES)[number];
export const EFFORTS = ["small", "medium", "large"] as const;
export type Effort = (typeof EFFORTS)[number];

export type ExperimentCard = {
  id: string;
  dimension: Dimension;
  title: LocalizedText;
  summary: LocalizedText;
  effort: Effort;
  weeks: number;
  /** How it went in all organizations; null until MIN_RESPONDENTS organizations finished it. */
  outcomes: Record<RunOutcome, number> | null;
  /** My organization's newest run, if any. */
  run: { id: string; status: RunStatus; outcome: RunOutcome | null } | null;
};
// GET /experiments
export type ExperimentList = {
  /** Best next steps first: focus, then weakest dimensions, not tried yet. At most three. */
  suggested: string[];
  experiments: ExperimentCard[];
};
// GET /experiments/:id
export type Experiment = ExperimentCard & {
  goal: LocalizedText;
  steps: LocalizedText[];
  /** How to tell that it worked. */
  success: LocalizedText;
};

export type Person = { id: string; name: string };
export type Run = {
  id: string;
  experiment: { id: string; dimension: Dimension; title: LocalizedText };
  status: RunStatus;
  /** Null after that person left. */
  owner: Person | null;
  startedOn: string;
  checkInEveryDays: number;
  /** Null once finished. */
  nextCheckInOn: string | null;
  lastCheckIn: { state: CheckInState; createdAt: string } | null;
  finishedAt: string | null;
  outcome: RunOutcome | null;
};
// GET /runs: running first, then newest
export type RunList = { runs: Run[] };
// GET /runs/:id
export type RunDetail = Run & {
  steps: LocalizedText[];
  success: LocalizedText;
  /** Which steps are done, by index. */
  stepsDone: number[];
  goal: string | null;
  learning: string | null;
  checkIns: {
    id: string;
    state: CheckInState;
    note: string | null;
    author: Person | null;
    createdAt: string;
  }[];
};
// POST /runs: answers Run; 409 "already_running" while the same experiment runs
export const startRunSchema = z.object({
  experimentId: idSchema,
  ownerId: idSchema,
  checkInEveryDays: z.union([z.literal(7), z.literal(14), z.literal(28)]),
  goal: nullableText(500),
});
// PATCH /runs/:id: answers RunDetail; 409 "run_finished" for every change after the end
export const updateRunSchema = z
  .object({
    ownerId: idSchema,
    goal: nullableText(500),
    stepsDone: z.array(z.number().int().min(0).max(50)).max(50),
  })
  .partial();
// POST /runs/:id/check-ins: answers RunDetail
export const checkInSchema = z.object({ state: z.enum(CHECK_IN_STATES), note: nullableText(2000) });
// POST /runs/:id/finish: answers RunDetail. "stopped" ends it without an outcome.
export const finishRunSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("done"), outcome: z.enum(RUN_OUTCOMES), learning: nullableText(2000) }),
  z.object({ status: z.literal("stopped"), learning: nullableText(2000) }),
]);

// ---- Team

export type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  /** "invited" until the first sign-in. */
  status: "invited" | "active";
  invitedAt: string;
  /** Whether they submitted the open round; null without one. */
  answered: boolean | null;
};
// GET /team
export type Team = { members: TeamMember[]; seats: number };
// POST /team (lead): invites people; answers Team; 409 "no_seats", 409 "email_taken"
export const inviteSchema = z.object({ emails: z.array(emailSchema).min(1).max(50) });
// POST /team/:id/resend (lead): answers Team
// PATCH /team/:id (lead): answers Team; 409 "last_lead" when the organization would have no lead
export const updateTeamMemberSchema = z.object({ role: z.enum(MEMBER_ROLES) });
// DELETE /team/:id (lead): deletes the account and its answers; closed results stay. Answers Team

// ---- Messages to Meldgrove

export type SupportThread = {
  id: string;
  subject: string;
  status: "open" | "closed";
  createdAt: string;
  updatedAt: string;
  /** Meldgrove answered since the person last opened it. */
  unread: boolean;
};
export type SupportMessage = {
  id: string;
  /** The sender's name; "from" says which side. */
  author: string;
  from: "member" | "admin";
  body: string;
  createdAt: string;
};
// GET /support (my own threads)
export type SupportThreadList = { threads: SupportThread[] };
// GET /support/:id
export type SupportThreadDetail = SupportThread & { messages: SupportMessage[] };
// POST /support: answers SupportThreadDetail
export const newThreadSchema = z.object({
  subject: z.string().trim().min(1).max(150),
  body: z.string().trim().min(1).max(5000),
});
// POST /support/:id/messages: answers SupportThreadDetail; reopens a closed thread
export const newMessageSchema = z.object({ body: z.string().trim().min(1).max(5000) });

// ---- Start page

export const TASK_TYPES = [
  "invite_colleagues",
  "start_round",
  "answer",
  "remind_colleagues",
  "choose_focus",
  "start_experiment",
  "check_in",
  "add_passkey",
] as const;
export type TaskType = (typeof TASK_TYPES)[number];
export type Task = {
  /** Stable per task, for React keys. */
  id: string;
  type: TaskType;
  /** Where to do it: a path in the app. */
  href: string;
  /** YYYY-MM-DD. */
  dueOn: string | null;
  overdue: boolean;
  /** What the task is about, e.g. an experiment's title. */
  subject: LocalizedText | null;
  /** answer: statements answered so far of all; remind_colleagues: submitted of invited. */
  progress: { done: number; of: number } | null;
};
// GET /home
export type Home = {
  tasks: Task[];
  openRound: RoundSummary | null;
  nextRoundOn: string | null;
  results: Results;
  runs: Run[];
  /** People in the organization, including invited ones. */
  people: number;
};
