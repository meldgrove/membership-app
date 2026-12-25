import { Hono } from "hono";
import { newAdminSchema, updateAdminSchema } from "@membership/shared/api/admin";
import { getDb } from "../../db/client";
import type { AdminEnv } from "../../http/env";
import { idParam, jsonBody, requireAdmin } from "../../http/middleware";
import { addAdmin, adminNames, changeAdminRole, listAdmins, removeAdmin } from "../../services/admins";

const router = new Hono<AdminEnv>();

router.get("/admins/names", async (c) => {
  requireAdmin(c);
  return c.json(await adminNames(getDb()));
});

router.get("/admins", async (c) => {
  requireAdmin(c, "superadmin");
  return c.json(await listAdmins(getDb()));
});

router.post("/admins", async (c) => {
  const admin = requireAdmin(c, "superadmin");
  const input = await jsonBody(c, newAdminSchema);
  await getDb().transaction((tx) => addAdmin(tx, input, admin));
  return c.json(await listAdmins(getDb()), 201);
});

router.patch("/admins/:id", async (c) => {
  const admin = requireAdmin(c, "superadmin");
  const id = idParam(c);
  const { role } = await jsonBody(c, updateAdminSchema);
  await getDb().transaction((tx) => changeAdminRole(tx, id, role, admin));
  return c.json(await listAdmins(getDb()));
});

router.delete("/admins/:id", async (c) => {
  const admin = requireAdmin(c, "superadmin");
  const id = idParam(c);
  await getDb().transaction((tx) => removeAdmin(tx, id, admin));
  return c.json({ ok: true });
});

export default router;
