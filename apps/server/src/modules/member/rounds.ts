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
import { idParam, jsonBody, requireActiveMember, requireLead, requireMember } from "../../http/middleware";
import {
  closeEarly,
  openRound,
  questionnaire,
  roundList,
  roundSummaries,
  saveAnswer,
  submitAnswers,
} from "../../services/rounds";

const router = new Hono<MemberEnv>();

router.get("/rounds", async (c) => {
  const { id, organization } = requireMember(c);
  return c.json((await roundList(getDb(), id, organization)) satisfies RoundList);
});

router.post("/rounds", async (c) => {
  const lead = requireLead(c);
  const organizationId = lead.organization.id;
  const summary = await getDb().transaction(async (tx) => {
    const round = await openRound(tx, organizationId, lead);
    return (await roundSummaries(tx, { id: lead.id, organizationId }, round.id))[0]!;
  });
  return c.json(summary satisfies RoundSummary, 201);
});

router.post("/rounds/:id/close", async (c) => {
  const lead = requireLead(c);
  const roundId = idParam(c);
  const summary = await getDb().transaction((tx) => closeEarly(tx, lead, roundId));
  return c.json(summary satisfies RoundSummary);
});

router.get("/rounds/:id/questionnaire", async (c) => {
  const { id, organization } = requireMember(c);
  const own = await questionnaire(getDb(), { id, organizationId: organization.id }, idParam(c));
  return c.json(own satisfies Questionnaire);
});

router.put("/rounds/:id/answers", async (c) => {
  const person = requireActiveMember(c);
  const roundId = idParam(c);
  const answer = await jsonBody(c, saveAnswerSchema);
  const saved = await getDb().transaction((tx) => saveAnswer(tx, person, roundId, answer));
  return c.json(saved satisfies SavedAnswer);
});

router.post("/rounds/:id/submit", async (c) => {
  const person = requireActiveMember(c);
  const roundId = idParam(c);
  const round = await getDb().transaction((tx) => submitAnswers(tx, person, roundId));
  return c.json({ round } satisfies SubmitResult);
});

export default router;
