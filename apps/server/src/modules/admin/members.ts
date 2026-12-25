import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { memberQuerySchema, updateMemberSchema } from "@membership/shared/api/admin";
import type { Admin } from "../../auth/admin";
import { getDb } from "../../db/client";
import { users } from "../../db/schema";
import type { AdminEnv } from "../../http/env";
import { notFound } from "../../http/errors";
import { idParam, jsonBody, queryOf, requireAdmin } from "../../http/middleware";
import { refreshInbox } from "../../services/inbox";
import { listMembers, memberRow } from "../../services/members";
import { removeMember, resendInvitation, updateMember, type By } from "../../services/people";
import { closeIfComplete, lockOpenRound } from "../../services/rounds";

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
  await getDb().transaction(async (tx) => {
    const [user] = await tx
      .select({ organizationId: users.organizationId })
      .from(users)
      .where(eq(users.id, id));
    if (!user?.organizationId) throw notFound();
    // The round first: whoever is removed may be the last one it waited for.
    const round = await lockOpenRound(tx, user.organizationId);
    await removeMember(tx, id, by(admin), user.organizationId);
    if (round) await closeIfComplete(tx, round);
  });
  await refreshInbox();
  return c.json({ ok: true });
});

export default router;
