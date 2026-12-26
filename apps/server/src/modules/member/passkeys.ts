import { Hono } from "hono";
import {
  confirmSchema,
  passkeyChallengeSchema,
  testPasskeySchema,
  type BackupCodes,
} from "@membership/shared/api/member";
import {
  confirmWithCode,
  confirmWithPasskey,
  createBackupCodes,
  passkeyChallenge,
  sendConfirmationCode,
  verifyPasskey,
} from "../../auth/confirmation";
import type { MemberEnv } from "../../http/env";
import { idParam, jsonBody, requirePerson } from "../../http/middleware";

const router = new Hono<MemberEnv>();

router.post("/passkeys/challenge", async (c) => {
  const person = requirePerson(c);
  const { passkeyId } = await jsonBody(c, passkeyChallengeSchema);
  return c.json(await passkeyChallenge(person, passkeyId));
});

router.post("/passkeys/:id/test", async (c) => {
  const person = requirePerson(c);
  const { answer } = await jsonBody(c, testPasskeySchema);
  await verifyPasskey(person, answer, idParam(c));
  return c.json({ ok: true });
});

router.post("/confirmation/code", async (c) => {
  await sendConfirmationCode(requirePerson(c));
  return c.json({ ok: true });
});

router.post("/confirmation", async (c) => {
  const person = requirePerson(c);
  const input = await jsonBody(c, confirmSchema);
  if ("answer" in input) await confirmWithPasskey(person, input.answer);
  else await confirmWithCode(person, input);
  return c.json({ ok: true });
});

router.post("/backup-codes", async (c) => {
  return c.json({ codes: await createBackupCodes(requirePerson(c)) } satisfies BackupCodes, 201);
});

export default router;
