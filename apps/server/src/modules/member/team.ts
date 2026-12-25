import { Hono } from "hono";
import { inviteSchema, updateTeamMemberSchema, type Team } from "@membership/shared/api/member";
import { getDb } from "../../db/client";
import {
  lockOrganization,
  invitePeople,
  removeMember,
  resendInvitation,
  updateMember,
} from "../../services/people";
import type { MemberEnv } from "../../http/env";
import { idParam, jsonBody, requireLead, requireMember, type Member } from "../../http/middleware";
import { closeIfComplete, lockOpenRound } from "../../services/rounds";
import { teamOf } from "../../services/team";

const router = new Hono<MemberEnv>();
const by = (lead: Member) => ({ actor: lead, category: "member" as const });
const teamFor = (person: Member): Promise<Team> => teamOf(getDb(), person.organization.id, person.id);

router.get("/team", async (c) => {
  return c.json(await teamFor(requireMember(c)));
});

router.post("/team", async (c) => {
  const lead = requireLead(c);
  const { emails } = await jsonBody(c, inviteSchema);
  await getDb().transaction(async (tx) => {
    const organization = await lockOrganization(tx, lead.organization.id);
    const people = emails.map((email) => ({ email, locale: lead.locale }));
    await invitePeople(tx, organization, people, by(lead));
  });
  return c.json(await teamFor(lead), 201);
});

router.post("/team/:id/resend", async (c) => {
  const lead = requireLead(c);
  const userId = idParam(c);
  await getDb().transaction((tx) => resendInvitation(tx, userId, by(lead), lead.organization.id));
  return c.json(await teamFor(lead));
});

router.patch("/team/:id", async (c) => {
  const lead = requireLead(c);
  const userId = idParam(c);
  const changes = await jsonBody(c, updateTeamMemberSchema);
  await getDb().transaction((tx) => updateMember(tx, userId, changes, by(lead), lead.organization.id));
  return c.json(await teamFor(lead));
});

router.delete("/team/:id", async (c) => {
  const lead = requireLead(c);
  const userId = idParam(c);
  await getDb().transaction(async (tx) => {
    // The round first: whoever is removed may be the last one it waited for.
    const round = await lockOpenRound(tx, lead.organization.id);
    await removeMember(tx, userId, by(lead), lead.organization.id);
    if (round) await closeIfComplete(tx, round);
  });
  return c.json(await teamFor(lead));
});

export default router;
