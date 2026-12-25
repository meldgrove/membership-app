import { eq } from "drizzle-orm";
import type { MemberRole, AdminRole } from "@membership/shared/roles";
import type { Locale } from "@membership/shared/dimensions";
import type { OrganizationState } from "@membership/shared/api/member";
import { getDb } from "../db/client";
import { activityDays, organizations, users } from "../db/schema";
import { today } from "../core/dates";
import { organizationState } from "../core/organization";
import { auth } from "./auth";

/** The signed-in person of a request to the membership app. */
export type Person = {
  id: string;
  name: string;
  email: string;
  locale: Locale;
  emailReminders: boolean;
  adminRole: AdminRole | null;
  session: { id: string; method: "email" | "passkey"; createdAt: Date };
  organization: {
    id: string;
    name: string;
    role: MemberRole;
    state: OrganizationState;
    membershipEnd: string | null;
  } | null;
};

/** Reads the session and the person's current rights, so a change applies at once. */
export async function resolvePerson(headers: Headers): Promise<Person | null> {
  const found = await auth().api.getSession({ headers });
  if (!found) return null;
  const db = getDb();
  const [row] = await db
    .select({ user: users, organization: organizations })
    .from(users)
    .leftJoin(organizations, eq(organizations.id, users.organizationId))
    .where(eq(users.id, found.user.id));
  if (!row || (!row.organization && !row.user.adminRole)) return null;
  const { user, organization } = row;
  if (organization) await recordActivity(user.id);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    locale: user.locale,
    emailReminders: user.emailReminders,
    adminRole: user.adminRole,
    session: {
      id: found.session.id,
      method: (found.session as { method?: unknown }).method === "passkey" ? "passkey" : "email",
      createdAt: found.session.createdAt,
    },
    organization: organization && {
      id: organization.id,
      name: organization.name,
      role: user.role,
      state: organizationState(organization),
      membershipEnd: organization.membershipEnd,
    },
  };
}

const seen = new Set<string>();

/** Notes once per day that a member used the app. */
async function recordActivity(userId: string) {
  const day = today();
  const key = `${day}:${userId}`;
  if (seen.has(key)) return;
  if (seen.size > 10_000) seen.clear();
  await getDb()
    .insert(activityDays)
    .values({ userId, day })
    .onConflictDoNothing({ target: [activityDays.userId, activityDays.day] });
  seen.add(key);
}

/** Tests only: the database was emptied. */
export const forgetActivity = () => seen.clear();
