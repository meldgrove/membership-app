import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Locale } from "@membership/shared/dimensions";
import type { MemberRole } from "@membership/shared/roles";
import { audit, type LogActor } from "../core/audit";
import type { DbOrTx, Tx } from "../db/client";
import { activityDays, organizations, runs, sessions, users } from "../db/schema";
import { sendEmail } from "../email/enqueue";
import { invitationEmail } from "../email/messages";
import { AppError, conflict, notFound } from "../http/errors";

/** Who changes something, and in which app. */
export type By =
  | { actor: LogActor; category: "admin" }
  | { actor: LogActor & { organization: { id: string } }; category: "member" };
type Invitee = { email: string; name?: string; role?: MemberRole; locale: Locale };

/** Locks the organization, so that seats and leads are counted one change at a time. */
export async function lockOrganization(tx: Tx, id: string) {
  const [row] = await tx.select().from(organizations).where(eq(organizations.id, id)).for("update");
  if (!row) throw notFound();
  return row;
}

const emailTaken = (addresses: string[]) =>
  new AppError(409, "email_taken", "There is already an account with this email address", {
    emails: addresses.join(", "),
  });

/** Creates the accounts and sends the invitations. All or none. */
export async function invitePeople(tx: Tx, organizationId: string, people: Invitee[], by: By) {
  const organization = await lockOrganization(tx, organizationId);
  const unique = [...new Map(people.map((person) => [person.email, person])).values()];
  const taken = await tx
    .select({ email: users.email })
    .from(users)
    .where(
      and(
        inArray(
          users.email,
          unique.map((person) => person.email),
        ),
        // An admin without an organization can join one.
        sql`not (${users.organizationId} is null and ${users.adminRole} is not null)`,
      ),
    );
  if (taken.length > 0) throw emailTaken(taken.map((row) => row.email));
  const members = await tx.$count(users, eq(users.organizationId, organization.id));
  if (members + unique.length > organization.seats) throw conflict("All seats are taken", "no_seats");
  for (const person of unique) {
    const values = {
      organizationId: organization.id,
      role: person.role ?? "member",
      invitedAt: new Date(),
    };
    const [user] = await tx
      .insert(users)
      .values({ ...values, email: person.email, name: person.name ?? "", locale: person.locale })
      .onConflictDoUpdate({
        target: users.email,
        set: values,
        // Another organization may have invited the same address since the check above.
        setWhere: isNull(users.organizationId),
      })
      .returning();
    if (!user) throw emailTaken([person.email]);
    await sendInvitation(tx, user, organization.name, by.actor);
    await audit(tx, { ...by, action: "member.invited", organization, subject: user.email });
  }
}

async function sendInvitation(
  tx: DbOrTx,
  user: { id: string; email: string; locale: Locale },
  organization: string,
  actor: LogActor,
) {
  await sendEmail(
    tx,
    user,
    invitationEmail(user.locale, { email: user.email, organization, invitedBy: actor.name || null }),
  );
}

/** Lock the organization first. The member may have changed roles or left while we waited. */
async function lockMember(tx: Tx, userId: string, by: By) {
  const [organization] = await tx
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .innerJoin(users, eq(users.organizationId, organizations.id))
    .where(
      and(
        eq(users.id, userId),
        by.category === "member" ? eq(organizations.id, by.actor.organization.id) : undefined,
      ),
    )
    .for("update", { of: organizations });
  if (!organization) throw notFound();
  const [user] = await tx
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.organizationId, organization.id)))
    .for("update");
  if (!user) throw notFound();
  return { user, organization };
}

async function requireOtherLead(
  tx: Tx,
  user: { id: string; role: MemberRole; organizationId: string | null },
) {
  if (user.role !== "lead") return;
  const others = await tx.$count(
    users,
    and(
      eq(users.organizationId, user.organizationId!),
      eq(users.role, "lead"),
      sql`${users.id} <> ${user.id}`,
    ),
  );
  if (others === 0) throw conflict("The organization needs at least one lead", "last_lead");
}

/** Sends the invitation again. */
export async function resendInvitation(tx: Tx, userId: string, by: By) {
  const { user, organization } = await lockMember(tx, userId, by);
  if (user.joinedAt) throw conflict("This person has already joined");
  await tx.update(users).set({ invitedAt: new Date() }).where(eq(users.id, user.id));
  await sendInvitation(tx, user, organization.name, by.actor);
  await audit(tx, { ...by, action: "member.invited_again", organization, subject: user.email });
}

export async function updateMember(
  tx: Tx,
  userId: string,
  changes: { name?: string; role?: MemberRole },
  by: By,
) {
  const { user, organization } = await lockMember(tx, userId, by);
  if (changes.role === "member") await requireOtherLead(tx, user);
  await tx
    .update(users)
    .set({ ...changes, updatedAt: new Date() })
    .where(eq(users.id, user.id));
  if (changes.role && changes.role !== user.role)
    await audit(tx, {
      ...by,
      action: changes.role === "lead" ? "member.made_lead" : "member.made_member",
      organization,
      subject: user.name || user.email,
    });
}

/** Admins leave their organization but keep their accounts. Everything they did as members goes. */
export async function detachAdmins(tx: Tx, organizationId: string, ids: string[]) {
  if (ids.length === 0) return;
  await tx.delete(activityDays).where(inArray(activityDays.userId, ids));
  await tx.delete(sessions).where(inArray(sessions.userId, ids));
  await tx
    .update(runs)
    .set({ ownerId: null })
    .where(and(eq(runs.organizationId, organizationId), inArray(runs.ownerId, ids)));
  await tx.update(users).set({ organizationId: null, role: "member" }).where(inArray(users.id, ids));
}

/**
 * Deletes the account with its sessions and passkeys. The organization's answers
 * and results stay. An admin keeps the account.
 */
export async function removeMember(tx: Tx, userId: string, by: By) {
  const { user, organization } = await lockMember(tx, userId, by);
  await requireOtherLead(tx, user);
  // First the log: a lead may remove their own account, and the entry refers to it.
  await audit(tx, { ...by, action: "member.removed", organization, subject: user.name || user.email });
  if (user.adminRole) {
    await detachAdmins(tx, organization.id, [user.id]);
  } else {
    await tx.delete(users).where(eq(users.id, user.id));
  }
}
