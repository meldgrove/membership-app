import { z } from "zod";
import { LOG_CATEGORIES } from "@membership/shared/api/admin";
import { choiceParam, dateParam, idParam, pageParam, textParam } from "@/lib/search";

/** The log's address: ?q=…&category=security&organizationId=…&from=2026-12-01&to=2026-12-31&page=2 */
export const logSearch = z.object({
  q: textParam,
  category: choiceParam(LOG_CATEGORIES),
  organizationId: idParam,
  from: dateParam,
  to: dateParam,
  page: pageParam,
});
export type LogSearch = z.infer<typeof logSearch>;
