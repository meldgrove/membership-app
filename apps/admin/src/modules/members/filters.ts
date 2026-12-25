import { z } from "zod";
import { MEMBER_ROLES } from "@membership/shared/roles";
import { choiceParam, idParam, pageParam, textParam } from "@/lib/search";

export const MEMBER_STATUSES = ["invited", "active"] as const;

/** The list's address: ?q=…&organizationId=…&status=invited&role=lead&page=2 */
export const memberSearch = z.object({
  q: textParam,
  organizationId: idParam,
  status: choiceParam(MEMBER_STATUSES),
  role: choiceParam(MEMBER_ROLES),
  page: pageParam,
});
export type MemberSearch = z.infer<typeof memberSearch>;
