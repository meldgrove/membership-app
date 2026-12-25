import { z } from "zod";
import { choiceParam, pageParam, textParam } from "@/lib/search";

export const ORGANIZATION_STATES = ["active", "paused", "ended"] as const;

/** The list's address: ?q=…&state=paused&page=2 */
export const organizationSearch = z.object({
  q: textParam,
  state: choiceParam(ORGANIZATION_STATES),
  page: pageParam,
});
export type OrganizationSearch = z.infer<typeof organizationSearch>;
