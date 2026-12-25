import { Hono } from "hono";
import {
  checkInSchema,
  finishRunSchema,
  startRunSchema,
  updateRunSchema,
  type Run,
  type RunDetail,
  type RunList,
} from "@membership/shared/api/member";
import { getDb } from "../../db/client";
import type { MemberEnv } from "../../http/env";
import { idParam, jsonBody, requireActiveMember, requireMember } from "../../http/middleware";
import { checkIn, finishRun, runDetail, runRows, startRun, toRun, updateRun } from "../../services/runs";

const router = new Hono<MemberEnv>();

router.get("/runs", async (c) => {
  const { organization } = requireMember(c);
  return c.json({ runs: (await runRows(getDb(), organization.id)).map(toRun) } satisfies RunList);
});

router.post("/runs", async (c) => {
  const person = requireActiveMember(c);
  const input = await jsonBody(c, startRunSchema);
  const run = await getDb().transaction((tx) => startRun(tx, person, input));
  return c.json(run satisfies Run, 201);
});

router.get("/runs/:id", async (c) => {
  const { organization } = requireMember(c);
  return c.json((await runDetail(getDb(), organization.id, idParam(c))) satisfies RunDetail);
});

router.patch("/runs/:id", async (c) => {
  const { organization } = requireActiveMember(c);
  const runId = idParam(c);
  const input = await jsonBody(c, updateRunSchema);
  const run = await getDb().transaction((tx) => updateRun(tx, organization.id, runId, input));
  return c.json(run satisfies RunDetail);
});

router.post("/runs/:id/check-ins", async (c) => {
  const person = requireActiveMember(c);
  const runId = idParam(c);
  const input = await jsonBody(c, checkInSchema);
  const run = await getDb().transaction((tx) => checkIn(tx, person, runId, input));
  return c.json(run satisfies RunDetail, 201);
});

router.post("/runs/:id/finish", async (c) => {
  const person = requireActiveMember(c);
  const runId = idParam(c);
  const input = await jsonBody(c, finishRunSchema);
  const run = await getDb().transaction((tx) => finishRun(tx, person, runId, input));
  return c.json(run satisfies RunDetail);
});

export default router;
