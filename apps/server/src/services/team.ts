import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Team } from "@membership/shared/api/member";
import type { DbOrTx } from "../db/client";
import { organizations, rounds, submissions, users } from "../db/schema";

/** The organization's people as one of them sees them. Only leads see who has submitted, to remind the others. */
export async function teamOf(db: DbOrTx, organizationId: string, viewerId: string): Promise<Team> {
  const [organization] = await db
    .select({ seats: organizations.seats })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  const people = await db
    .select({ user: users, openRound: rounds.id, submittedAt: submissions.submittedAt })
    .from(users)
    .leftJoin(rounds, and(eq(rounds.organizationId, users.organizationId), isNull(rounds.closedAt)))
    .leftJoin(submissions, and(eq(submissions.roundId, rounds.id), eq(submissions.userId, users.id)))
    .where(eq(users.organizationId, organizationId))
    .orderBy(sql`${users.joinedAt} is null`, asc(sql`lower(${users.name})`), asc(users.email));
  const forLead = people.some(({ user }) => user.id === viewerId && user.role === "lead");
  return {
    seats: organization?.seats ?? 0,
    members: people.map(({ user, openRound, submittedAt }) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.joinedAt ? "active" : "invited",
      invitedAt: user.invitedAt.toISOString(),
      answered: forLead && openRound ? submittedAt !== null : null,
    })),
  };
}
