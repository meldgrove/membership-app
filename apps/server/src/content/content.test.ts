import { expect, it } from "vitest";
import { experimentSchema } from "@membership/shared/api/admin";
import { DIMENSIONS } from "@membership/shared/dimensions";
import { DEFAULT_EXPERIMENTS } from "./experiments";
import { DEFAULT_STATEMENTS } from "./statements";

it("has four statements and two valid experiments per dimension", () => {
  for (const dimension of DIMENSIONS) {
    expect(DEFAULT_STATEMENTS[dimension]).toHaveLength(4);
    const own = DEFAULT_EXPERIMENTS.filter((experiment) => experiment.dimension === dimension);
    expect(own).toHaveLength(2);
    for (const experiment of own) expect(() => experimentSchema.parse(experiment)).not.toThrow();
  }
});
