import { z } from "zod";
import type { Dimension, Locale, LocalizedText } from "../dimensions";
import { MEMBER_ROLES, type AdminRole, type MemberRole } from "../roles";
import type { Answer, DimensionResult, DimensionScores } from "../scoring";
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
  /** Backup codes not used yet. */
  backupCodes: number;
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

// ---- Passkeys (docs/architecture.md#changing-passkeys)
// Adding, renaming and removing one is part of the sign-in library, below /api/auth/passkey.
// Each change needs a confirmation of its own (error code CONFIRMATION_REQUIRED).

/** Passkeys and hardware keys per account. */
export const MAX_PASSKEYS = 10;
/** Codes in a new set of backup codes. */
export const BACKUP_CODES = 10;

/** An admin without a passkey at hand needs a backup code besides the code by email. */
export const needsBackupCode = (person: { adminRole: AdminRole | null; passkeys: number }) =>
  person.adminRole !== null && person.passkeys > 0;

// POST /passkeys/challenge: what the browser needs to ask for a passkey, any or a certain one.
export const passkeyChallengeSchema = z.object({ passkeyId: idSchema.optional() });
/** The browser's answer. The server checks the rest of it with the passkey's public key. */
export const passkeyAnswerSchema = z.looseObject({ id: z.string().min(1).max(2000) });
// POST /passkeys/:id/test: only checks that the passkey works.
export const testPasskeySchema = z.object({ answer: passkeyAnswerSchema });

// POST /confirmation/code: sends a code by email to the signed-in person.
// POST /confirmation: allows one change to the passkeys or backup codes in the next five minutes.
export const confirmSchema = z.union([
  z.object({ answer: passkeyAnswerSchema }),
  z.object({
    code: z.string().regex(/^\d{6}$/),
    /** People may type it with or without dashes, spaces and capitals. */
    backupCode: z
      .string()
      .max(100)
      .transform((value) => value.toLowerCase().replace(/[^a-z0-9]/g, ""))
      .optional(),
  }),
]);

// POST /backup-codes: a new set, for admins with a passkey. The old codes stop working.
export type BackupCodes = { codes: string[] };

// ---- Rounds and the questionnaire

export type RoundSummary = {
  id: string;
  number: number;
  status: "open" | "closed";
  openedAt: string;
  /** The day to answer by. The round stays open after it, until a lead submits the answers. */
  dueOn: string;
  closedAt: string | null;
  /** Statements answered so far, of all. */
  answered: number;
  total: number;
};
// GET /rounds: newest first
export type RoundList = {
  rounds: RoundSummary[];
  /** When the next round opens by itself; null while one is open and before the first. */
  nextRoundOn: string | null;
  /** Everyone in the organization, invited people included. */
  people: number;
};
// POST /rounds (lead): opens a round, answers RoundSummary; 409 "round_open" while one is open

export type Statement = { id: string; dimension: Dimension; text: LocalizedText };
// GET /rounds/:id/questionnaire: the organization's shared answers, for everyone in it
export type Questionnaire = {
  round: RoundSummary;
  statements: Statement[];
  /** By statement id. Statements not answered yet are missing. */
  answers: Record<string, Answer>;
};
// PUT /rounds/:id/answers (lead): saves one answer, the last one wins; 409 "round_closed"
export const saveAnswerSchema = z.object({
  statementId: idSchema,
  value: z.union([z.number().int().min(1).max(5), z.null(), z.literal("not_applicable")]),
});
export type SavedAnswer = { answered: number; savedAt: string };
// POST /rounds/:id/submit (lead): closes the round with its results; 422 when statements are missing, 409 "round_closed"
export type SubmitResult = { round: RoundSummary };

// ---- Results

export type ClosedRound = {
  id: string;
  number: number;
  closedAt: string;
  scores: DimensionScores;
};
// GET /results
export type Results = {
  /** Closed rounds, oldest first. */
  rounds: ClosedRound[];
  /** The average of other organizations; null values below MIN_PEERS. */
  peers: DimensionScores;
  /** The dimensions the organization wants to improve until the next round. */
  focus: Dimension[];
};
// GET /results/dimensions/:dimension?round=<id> (default: newest closed round)
export type DimensionDetail = {
  dimension: Dimension;
  round: ClosedRound;
  result: DimensionResult;
  peers: number | null;
  history: { number: number; closedAt: string; score: number | null }[];
  statements: {
    id: string;
    text: LocalizedText;
    answer: Answer;
    /** The answer in the round before; missing when it was not asked then. */
    previous?: Answer;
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
  /** How it went in all organizations; null until MIN_OUTCOMES organizations finished it. */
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
};
// GET /team
export type Team = { members: TeamMember[]; seats: number };
// POST /team (lead): invites people; answers Team; 409 "no_seats", 409 "email_taken"
export const inviteSchema = z.object({ emails: z.array(emailSchema).min(1).max(50) });
// POST /team/:id/resend (lead): answers Team
// PATCH /team/:id (lead): answers Team; 409 "last_lead" when the organization would have no lead
export const updateTeamMemberSchema = z.object({ role: z.enum(MEMBER_ROLES) });
// DELETE /team/:id (lead): deletes the account; the organization's answers and results stay. Answers Team

// ---- Messages to the Twinebrook team

export type SupportThread = {
  id: string;
  subject: string;
  status: "open" | "closed";
  createdAt: string;
  updatedAt: string;
  /** The Twinebrook team answered since the person last opened it. */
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
  "start_round",
  "answer",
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
  /** answer: statements answered so far of all. */
  progress: { done: number; of: number } | null;
};
// GET /home
export type Home = {
  tasks: Task[];
  openRound: RoundSummary | null;
  nextRoundOn: string | null;
  results: Results;
  runs: Run[];
};
