import { Hono } from "hono";
import { memberQuerySchema, updateMemberSchema } from "@membership/shared/api/admin";
import type { Admin } from "../../auth/admin";
import { getDb } from "../../db/client";
import type { AdminEnv } from "../../http/env";
import { idParam, jsonBody, queryOf, requireAdmin } from "../../http/middleware";
import { refreshInbox } from "../../services/inbox";
import { listMembers, memberRow } from "../../services/members";
import { removeMember, resendInvitation, updateMember, type By } from "../../services/people";

const router = new Hono<AdminEnv>();
const by = (admin: Admin): By => ({ actor: admin, category: "admin" });

router.get("/members", async (c) => {
  requireAdmin(c);
  return c.json(await listMembers(getDb(), queryOf(c, memberQuerySchema)));
});

router.patch("/members/:id", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  const changes = await jsonBody(c, updateMemberSchema);
  await getDb().transaction((tx) => updateMember(tx, id, changes, by(admin)));
  return c.json(await memberRow(getDb(), id));
});

router.post("/members/:id/resend", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  await getDb().transaction((tx) => resendInvitation(tx, id, by(admin)));
  await refreshInbox();
  return c.json({ ok: true });
});

router.delete("/members/:id", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  await getDb().transaction((tx) => removeMember(tx, id, by(admin)));
  await refreshInbox();
  return c.json({ ok: true });
});

export default router;
