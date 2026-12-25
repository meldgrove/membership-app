import { z } from "zod";
import { INBOX_STATUSES, INBOX_TYPES } from "@membership/shared/api/admin";
import { choiceParam, pageParam } from "@/lib/search";

/** The inbox's address: ?status=snoozed&type=message&mine=true&page=2 */
export const inboxSearch = z.object({
  status: choiceParam(INBOX_STATUSES),
  type: choiceParam(INBOX_TYPES),
  mine: z.literal(true).optional().catch(undefined),
  page: pageParam,
});
export type InboxSearch = z.infer<typeof inboxSearch>;
