import { Hono } from "hono";
import type { Experiment, ExperimentList } from "@membership/shared/api/member";
import { scoresOf } from "@membership/shared/scoring";
import { getDb } from "../../db/client";
import type { MemberEnv } from "../../http/env";
import { idParam, requireMember } from "../../http/middleware";
import { experimentCards, experimentDetail, experimentList } from "../../services/experiments";
import { closedRounds, focusOf } from "../../services/results";

const router = new Hono<MemberEnv>();

router.get("/experiments", async (c) => {
  const { organization } = requireMember(c);
  const db = getDb();
  const newest = (await closedRounds(db, organization.id)).at(-1);
  const list = experimentList(
    await experimentCards(db, organization.id),
    await focusOf(db, organization.id),
    newest ? scoresOf(newest.results) : null,
  );
  return c.json(list satisfies ExperimentList);
});

router.get("/experiments/:id", async (c) => {
  const { organization } = requireMember(c);
  const experiment = await experimentDetail(getDb(), organization.id, idParam(c));
  return c.json(experiment satisfies Experiment);
});

export default router;
