import type { Home, OrganizationState, Task, TaskType } from "@membership/shared/api/member";
import type { AdminRole, MemberRole } from "@membership/shared/roles";
import { MIN_RESPONDENTS } from "@membership/shared/scoring";
import { addDays, today } from "../core/dates";

/** Check-ins show up as tasks this many days ahead. */
const CHECK_IN_AHEAD_DAYS = 2;

type Facts = Omit<Home, "tasks"> & {
  person: { id: string; adminRole: AdminRole | null; passkeys: number; role: MemberRole };
  state: OrganizationState;
  /** Statements of the open round the person has answered, of all. */
  progress: { done: number; of: number } | null;
};

/** What the person should do next, most important first. */
export function tasksFor(facts: Facts, day = today()): Task[] {
  if (facts.state !== "active") return [];
  const { person, openRound, results } = facts;
  const lead = person.role === "lead";
  const tasks: Task[] = [];
  const add = (type: TaskType, href: string, details: Partial<Task> = {}) =>
    tasks.push({
      id: type,
      type,
      href,
      dueOn: null,
      subject: null,
      progress: null,
      ...details,
      overdue: Boolean(details.dueOn && details.dueOn < day),
    });

  // Admins cannot open the admin app without a passkey; for a lead it is only the safer sign-in.
  if (person.passkeys === 0 && person.adminRole) add("add_passkey", "/settings");
  const enough = facts.people >= MIN_RESPONDENTS;
  if (lead && !enough) add("invite_colleagues", "/team");
  if (lead && enough && !openRound && results.rounds.length === 0) add("start_round", "/check");
  if (openRound && openRound.mine !== "submitted")
    add("answer", "/check", { dueOn: openRound.dueOn, progress: facts.progress });
  if (lead && openRound?.mine === "submitted" && openRound.respondents < openRound.invited)
    add("remind_colleagues", "/check", {
      dueOn: openRound.dueOn,
      progress: { done: openRound.respondents, of: openRound.invited },
    });
  if (lead && results.rounds.length > 0 && results.focus.length === 0) add("choose_focus", "/results");
  const running = facts.runs.filter((run) => run.status === "running");
  if (results.rounds.length > 0 && running.length === 0) add("start_experiment", "/experiments");
  const soon = addDays(day, CHECK_IN_AHEAD_DAYS);
  for (const run of running)
    if (run.owner?.id === person.id && run.nextCheckInOn && run.nextCheckInOn <= soon)
      add("check_in", `/experiments/runs/${run.id}`, {
        id: `check_in:${run.id}`,
        dueOn: run.nextCheckInOn,
        subject: run.experiment.title,
      });
  if (person.passkeys === 0 && lead && !person.adminRole) add("add_passkey", "/settings");
  return tasks;
}
