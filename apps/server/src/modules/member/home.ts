import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Home } from "@membership/shared/api/member";
import { getDb } from "../../db/client";
import { passkeys } from "../../db/schema";
import type { MemberEnv } from "../../http/env";
import { requireMember } from "../../http/middleware";
import { tasksFor } from "../../services/home";
import { resultsFor } from "../../services/results";
import { roundList } from "../../services/rounds";
import { runRows, toRun } from "../../services/runs";

const router = new Hono<MemberEnv>();

router.get("/home", async (c) => {
  const { id, adminRole, organization } = requireMember(c);
  const db = getDb();
  const { rounds, nextRoundOn } = await roundList(db, organization);
  const home = {
    openRound: rounds.find((round) => round.status === "open") ?? null,
    nextRoundOn,
    results: await resultsFor(db, organization.id),
    runs: (await runRows(db, organization.id)).map(toRun),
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
  });
  return c.json({ tasks, ...home } satisfies Home);
});

export default router;
