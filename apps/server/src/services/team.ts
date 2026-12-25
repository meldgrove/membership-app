import { asc, eq, sql } from "drizzle-orm";
import type { Team } from "@membership/shared/api/member";
import type { DbOrTx } from "../db/client";
import { organizations, users } from "../db/schema";

/** The organization's people as one of them sees them. */
export async function teamOf(db: DbOrTx, organizationId: string): Promise<Team> {
  const [organization] = await db
    .select({ seats: organizations.seats })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  const people = await db
    .select()
    .from(users)
    .where(eq(users.organizationId, organizationId))
    .orderBy(sql`${users.joinedAt} is null`, asc(sql`lower(${users.name})`), asc(users.email));
  return {
    seats: organization?.seats ?? 0,
    members: people.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.joinedAt ? "active" : "invited",
      invitedAt: user.invitedAt.toISOString(),
    })),
  };
}
