import { eq, isNotNull, sql } from "drizzle-orm";
import type { AdminList, AdminNames, newAdminSchema } from "@membership/shared/api/admin";
import type { AdminRole } from "@membership/shared/roles";
import type { z } from "zod";
import { audit, type LogActor } from "../core/audit";
import type { DbOrTx, Tx } from "../db/client";
import { adminHandoffs, adminSessions, inboxItems, passkeys, users } from "../db/schema";
import { sendEmail } from "../email/enqueue";
import { adminInvitationEmail } from "../email/messages";
import { conflict, notFound } from "../http/errors";

const byName = sql`lower(coalesce(nullif(${users.name}, ''), ${users.email}))`;

export async function listAdmins(db: DbOrTx): Promise<AdminList> {
  const rows = await db
    .select({ user: users, passkeys: db.$count(passkeys, eq(passkeys.userId, users.id)) })
    .from(users)
    .where(isNotNull(users.adminRole))
    .orderBy(byName);
  return {
    admins: rows.map((row) => ({
      id: row.user.id,
      name: row.user.name,
      email: row.user.email,
      role: row.user.adminRole!,
      passkeys: row.passkeys,
      lastSignInAt: row.user.lastSignInAt?.toISOString() ?? null,
    })),
  };
}

export async function adminNames(db: DbOrTx): Promise<AdminNames> {
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(isNotNull(users.adminRole))
    .orderBy(byName);
  return { admins: rows.map(({ id, name, email }) => ({ id, name: name || email })) };
}

const log = (
  tx: Tx,
  action: "admin.added" | "admin.role_changed" | "admin.removed",
  actor: LogActor,
  user: { name: string; email: string },
) => audit(tx, { category: "security", action, actor, subject: user.name || user.email });

/** Gives a member access, or creates an account without an organization. */
export async function addAdmin(tx: Tx, input: z.infer<typeof newAdminSchema>, actor: LogActor) {
  const { email, name, role, locale } = input;
  const [user] = await tx
    .insert(users)
    .values({ email, name, locale, adminRole: role })
    .onConflictDoUpdate({
      target: users.email,
      set: { adminRole: role, updatedAt: sql`now()` },
      setWhere: sql`${users.adminRole} is null`,
    })
    .returning();
  if (!user) throw conflict("This person is already an admin", "email_taken");
  await sendEmail(tx, user, adminInvitationEmail(user.locale));
  await log(tx, "admin.added", actor, user);
}

/** Locks the admin, and every superadmin, so that parallel changes cannot leave none. */
async function lockAdmin(tx: Tx, id: string, keepsSuperadmin: boolean) {
  const superadmins = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.adminRole, "superadmin"))
    .orderBy(users.id)
    .for("update");
  const [user] = await tx.select().from(users).where(eq(users.id, id)).for("update");
  if (!user?.adminRole) throw notFound();
  if (!keepsSuperadmin && superadmins.length === 1 && superadmins[0]!.id === id)
    throw conflict("There must be at least one superadmin", "last_superadmin");
  return user;
}

export async function changeAdminRole(tx: Tx, id: string, role: AdminRole, actor: LogActor) {
  const user = await lockAdmin(tx, id, role === "superadmin");
  if (user.adminRole === role) return;
  await tx
    .update(users)
    .set({ adminRole: role, updatedAt: sql`now()` })
    .where(eq(users.id, id));
  await log(tx, "admin.role_changed", actor, user);
}

/** Ends the access at once. An account without an organization has no use left and is deleted. */
export async function removeAdmin(tx: Tx, id: string, actor: LogActor) {
  const user = await lockAdmin(tx, id, false);
  await log(tx, "admin.removed", actor, user);
  if (!user.organizationId) {
    await tx.delete(users).where(eq(users.id, id));
    return;
  }
  await tx
    .update(users)
    .set({ adminRole: null, updatedAt: sql`now()` })
    .where(eq(users.id, id));
  // Reinstating the role must not revive an unfinished sign-in.
  await tx.delete(adminHandoffs).where(eq(adminHandoffs.userId, id));
  await tx.delete(adminSessions).where(eq(adminSessions.userId, id));
  await tx.update(inboxItems).set({ assigneeId: null }).where(eq(inboxItems.assigneeId, id));
}
