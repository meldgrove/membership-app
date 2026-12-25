import { Hono } from "hono";
import {
  adminInviteSchema,
  deleteOrganizationSchema,
  newOrganizationSchema,
  organizationQuerySchema,
  updateOrganizationSchema,
} from "@membership/shared/api/admin";
import type { Admin } from "../../auth/admin";
import { getDb } from "../../db/client";
import type { AdminEnv } from "../../http/env";
import { idParam, jsonBody, queryOf, requireAdmin } from "../../http/middleware";
import { refreshInbox } from "../../services/inbox";
import {
  createOrganization,
  deleteOrganization,
  listOrganizations,
  organizationDetail,
  updateOrganization,
} from "../../services/organizations";
import { invitePeople, lockOrganization, type By } from "../../services/people";

const router = new Hono<AdminEnv>();
const by = (admin: Admin): By => ({ actor: admin, category: "admin" });

router.get("/organizations", async (c) => {
  requireAdmin(c);
  return c.json(await listOrganizations(getDb(), queryOf(c, organizationQuerySchema)));
});

router.post("/organizations", async (c) => {
  const admin = requireAdmin(c);
  const input = await jsonBody(c, newOrganizationSchema);
  const id = await getDb().transaction((tx) => createOrganization(tx, input, by(admin)));
  await refreshInbox();
  return c.json(await organizationDetail(getDb(), id), 201);
});

router.get("/organizations/:id", async (c) => {
  requireAdmin(c);
  return c.json(await organizationDetail(getDb(), idParam(c)));
});

router.patch("/organizations/:id", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  const changes = await jsonBody(c, updateOrganizationSchema);
  await getDb().transaction((tx) => updateOrganization(tx, id, changes, by(admin)));
  await refreshInbox();
  return c.json(await organizationDetail(getDb(), id));
});

router.delete("/organizations/:id", async (c) => {
  const admin = requireAdmin(c, "superadmin");
  const id = idParam(c);
  const { confirmName } = await jsonBody(c, deleteOrganizationSchema);
  await getDb().transaction((tx) => deleteOrganization(tx, id, confirmName, by(admin)));
  await refreshInbox();
  return c.json({ ok: true });
});

router.post("/organizations/:id/members", async (c) => {
  const admin = requireAdmin(c);
  const id = idParam(c);
  const person = await jsonBody(c, adminInviteSchema);
  await getDb().transaction(async (tx) =>
    invitePeople(tx, await lockOrganization(tx, id), [person], by(admin)),
  );
  await refreshInbox();
  return c.json(await organizationDetail(getDb(), id), 201);
});

export default router;
