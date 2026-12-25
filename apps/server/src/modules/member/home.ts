import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Home } from "@membership/shared/api/member";
import { getDb } from "../../db/client";
import { passkeys, users } from "../../db/schema";
import type { MemberEnv } from "../../http/env";
import { requireMember } from "../../http/middleware";
import { tasksFor } from "../../services/home";
import { resultsFor } from "../../services/results";
import { questionnaire, roundList } from "../../services/rounds";
import { runRows, toRun } from "../../services/runs";

const router = new Hono<MemberEnv>();

router.get("/home", async (c) => {
  const { id, adminRole, organization } = requireMember(c);
  const db = getDb();
  const scope = { id, organizationId: organization.id };
  const { rounds, nextRoundOn } = await roundList(db, id, organization);
  const openRound = rounds.find((round) => round.status === "open") ?? null;
  const own = openRound && (await questionnaire(db, scope, openRound.id));
  const home = {
    openRound,
    nextRoundOn,
    results: await resultsFor(db, scope),
    runs: (await runRows(db, organization.id)).map(toRun),
    people: await db.$count(users, eq(users.organizationId, organization.id)),
  };
  const tasks = tasksFor({
    ...home,
    person: {
      id,
      adminRole,
      role: organization.role,
      passkeys: await db.$count(passkeys, eq(passkeys.userId, id)),
    },
    state: organization.state,
    progress: own && { done: Object.keys(own.answers).length, of: own.statements.length },
  });
  return c.json({ tasks, ...home } satisfies Home);
});

export default router;
