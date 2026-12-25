import type { Statement } from "@membership/shared/api/member";
import { computeResults } from "@membership/shared/scoring";
import { addDays, today } from "../../core/dates";
import { getDb } from "../../db/client";
import { answers, checkIns, experiments, rounds, runs, statements } from "../../db/schema";
import { adminCookie, createStatements, createUser } from "../../test/helpers";

/** Shared by the tests of the admin API. */
export async function signIn(adminRole: "admin" | "superadmin" = "superadmin", name = "Ada Admin") {
  const user = await createUser({ adminRole, name });
  return { user, cookie: await adminCookie(user.id) };
}

async function askedStatements(): Promise<Statement[]> {
  const known = await getDb().select().from(statements);
  return (known.length > 0 ? known : await createStatements()).map(({ id, dimension, text }) => ({
    id,
    dimension,
    text,
  }));
}

/** A closed round with the same answer for every statement. */
export async function closedRound(
  organizationId: string,
  values: { number?: number; value?: number; closedAt?: Date } = {},
) {
  const { number = 1, value = 3, closedAt = new Date() } = values;
  const asked = await askedStatements();
  const [round] = await getDb()
    .insert(rounds)
    .values({
      organizationId,
      number,
      statements: asked,
      openedAt: new Date(closedAt.getTime() - 86_400_000),
      dueOn: addDays(today(), -1),
      closedAt,
      results: computeResults(asked.map(({ dimension }) => ({ dimension, value }))),
    })
    .returning();
  await answer(round!, asked.length, value);
  return round!;
}

/** An open round with this many answers. */
export async function openRound(organizationId: string, answered = 0, dueInDays = 3, number = 1) {
  const [round] = await getDb()
    .insert(rounds)
    .values({
      organizationId,
      number,
      statements: await askedStatements(),
      dueOn: addDays(today(), dueInDays),
    })
    .returning();
  await answer(round!, answered, 3);
  return round!;
}

async function answer(round: typeof rounds.$inferSelect, count: number, value: number) {
  if (count > 0)
    await getDb()
      .insert(answers)
      .values(
        round.statements.slice(0, count).map(({ id }) => ({ roundId: round.id, statementId: id, value })),
      );
}

const text = (value: string) => ({ de: `${value} de`, en: `${value} en` });
export const EXPERIMENT = {
  dimension: "people" as const,
  title: text("title"),
  summary: text("summary"),
  goal: text("goal"),
  steps: [text("step")],
  success: text("success"),
  effort: "small" as const,
  weeks: 2,
  published: true,
};

export async function createRun(
  organizationId: string,
  values: Partial<typeof runs.$inferInsert> & { state?: "on_track" | "stuck"; note?: string } = {},
) {
  const { state, note, ...run } = values;
  const [experiment] = await getDb().insert(experiments).values(EXPERIMENT).returning();
  const [row] = await getDb()
    .insert(runs)
    .values({
      organizationId,
      experimentId: experiment!.id,
      steps: experiment!.steps,
      startedOn: addDays(today(), -20),
      checkInEveryDays: 7,
      nextCheckInOn: addDays(today(), 3),
      ...run,
    })
    .returning();
  if (state) await getDb().insert(checkIns).values({ runId: row!.id, state, note });
  return row!;
}
