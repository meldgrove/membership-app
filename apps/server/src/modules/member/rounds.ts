import { Hono } from "hono";
import {
  saveAnswerSchema,
  type Questionnaire,
  type RoundList,
  type RoundSummary,
  type SavedAnswer,
  type SubmitResult,
} from "@membership/shared/api/member";
import { getDb } from "../../db/client";
import type { MemberEnv } from "../../http/env";
import { idParam, jsonBody, requireLead, requireMember } from "../../http/middleware";
import {
  openRound,
  questionnaire,
  roundList,
  roundSummary,
  saveAnswer,
  submitAnswers,
} from "../../services/rounds";

const router = new Hono<MemberEnv>();

router.get("/rounds", async (c) => {
  return c.json((await roundList(getDb(), requireMember(c).organization)) satisfies RoundList);
});

router.post("/rounds", async (c) => {
  const lead = requireLead(c);
  const summary = await getDb().transaction(async (tx) =>
    roundSummary(tx, await openRound(tx, lead.organization.id, lead)),
  );
  return c.json(summary satisfies RoundSummary, 201);
});

router.get("/rounds/:id/questionnaire", async (c) => {
  const { organization } = requireMember(c);
  return c.json((await questionnaire(getDb(), organization.id, idParam(c))) satisfies Questionnaire);
});

router.put("/rounds/:id/answers", async (c) => {
  const lead = requireLead(c);
  const roundId = idParam(c);
  const answer = await jsonBody(c, saveAnswerSchema);
  const saved = await getDb().transaction((tx) => saveAnswer(tx, lead, roundId, answer));
  return c.json(saved satisfies SavedAnswer);
});

router.post("/rounds/:id/submit", async (c) => {
  const lead = requireLead(c);
  const roundId = idParam(c);
  const round = await getDb().transaction((tx) => submitAnswers(tx, lead, roundId));
  return c.json({ round } satisfies SubmitResult);
});

export default router;
