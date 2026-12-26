import { Hono } from "hono";
import { eq, sql } from "drizzle-orm";
import {
  adminHandoffSchema,
  updateMeSchema,
  type AdminHandoff,
  type AppConfig,
  type Me,
} from "@membership/shared/api/member";
import { config } from "../../config";
import { getDb } from "../../db/client";
import { backupCodes, passkeys, users } from "../../db/schema";
import { createAdminHandoff } from "../../auth/admin";
import type { Person } from "../../auth/member";
import type { MemberEnv } from "../../http/env";
import { jsonBody, requirePerson } from "../../http/middleware";

const router = new Hono<MemberEnv>();

async function meOf(person: Person): Promise<Me> {
  const db = getDb();
  const { id, name, email, locale, emailReminders, adminRole, organization } = person;
  return {
    id,
    name,
    email,
    locale,
    emailReminders,
    adminRole,
    signedInWith: person.session.method,
    passkeys: await db.$count(passkeys, eq(passkeys.userId, id)),
    backupCodes: await db.$count(backupCodes, eq(backupCodes.userId, id)),
    organization,
  };
}

router.get("/config", (c) => {
  const { APP_NAME, ADMIN_URL } = config();
  return c.json({ appName: APP_NAME, adminUrl: ADMIN_URL } satisfies AppConfig);
});

router.get("/me", async (c) => c.json(await meOf(requirePerson(c))));

router.patch("/me", async (c) => {
  const person = requirePerson(c);
  const changes = await jsonBody(c, updateMeSchema);
  await getDb()
    .update(users)
    .set({ ...changes, updatedAt: sql`now()` })
    .where(eq(users.id, person.id));
  return c.json(await meOf({ ...person, ...changes }));
});

router.post("/admin-handoff", async (c) => {
  const person = requirePerson(c);
  const { state } = await jsonBody(c, adminHandoffSchema);
  return c.json({ url: await createAdminHandoff(person, state) } satisfies AdminHandoff);
});

export default router;
