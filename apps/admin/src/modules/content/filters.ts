import { z } from "zod";
import { DIMENSIONS } from "@membership/shared/dimensions";
import { choiceParam } from "@/lib/search";

export const PUBLISHED_STATES = ["published", "draft"] as const;

/** The list of experiments: ?dimension=people&status=draft */
export const experimentSearch = z.object({
  dimension: choiceParam(DIMENSIONS),
  status: choiceParam(PUBLISHED_STATES),
});
export type ExperimentSearch = z.infer<typeof experimentSearch>;
