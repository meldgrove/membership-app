import { DIMENSIONS } from "@membership/shared/dimensions";
import { getDb } from "../db/client";
import { experiments, statements } from "../db/schema";
import { DEFAULT_EXPERIMENTS } from "./experiments";
import { DEFAULT_STATEMENTS } from "./statements";

/** Adds the first statements and experiments to a new installation. Later changes belong to the admins. */
export async function ensureDefaults() {
  await getDb().transaction(async (tx) => {
    if ((await tx.$count(statements)) === 0)
      await tx
        .insert(statements)
        .values(
          DIMENSIONS.flatMap((dimension) =>
            DEFAULT_STATEMENTS[dimension].map((text, index) => ({ dimension, text, position: index + 1 })),
          ),
        );
    if ((await tx.$count(experiments)) === 0) await tx.insert(experiments).values(DEFAULT_EXPERIMENTS);
  });
}
