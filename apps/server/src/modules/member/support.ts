import { Hono } from "hono";
import {
  newMessageSchema,
  newThreadSchema,
  type SupportThreadDetail,
  type SupportThreadList,
} from "@membership/shared/api/member";
import { getDb } from "../../db/client";
import type { MemberEnv } from "../../http/env";
import { idParam, jsonBody, requireActiveMember, requireMember } from "../../http/middleware";
import { refreshInbox } from "../../services/inbox";
import { ownThreads, readThread, startThread, writeToThread } from "../../services/support";

const router = new Hono<MemberEnv>();

router.get("/support", async (c) => {
  const { id } = requireMember(c);
  return c.json({ threads: await ownThreads(getDb(), id) } satisfies SupportThreadList);
});

router.post("/support", async (c) => {
  const person = requireActiveMember(c);
  const input = await jsonBody(c, newThreadSchema);
  const thread = await getDb().transaction((tx) => startThread(tx, person, input));
  await refreshInbox();
  return c.json(thread satisfies SupportThreadDetail, 201);
});

router.get("/support/:id", async (c) => {
  const { id } = requireMember(c);
  const threadId = idParam(c);
  const thread = await getDb().transaction((tx) => readThread(tx, threadId, id));
  return c.json(thread satisfies SupportThreadDetail);
});

router.post("/support/:id/messages", async (c) => {
  const person = requireActiveMember(c);
  const threadId = idParam(c);
  const { body } = await jsonBody(c, newMessageSchema);
  const thread = await getDb().transaction((tx) => writeToThread(tx, person, threadId, body));
  await refreshInbox();
  return c.json(thread satisfies SupportThreadDetail, 201);
});

export default router;
