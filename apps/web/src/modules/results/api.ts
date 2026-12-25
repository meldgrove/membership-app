import { queryOptions } from "@tanstack/react-query";
import type { Dimension } from "@membership/shared/dimensions";
import type { DimensionDetail, Results } from "@membership/shared/api/member";
import { api } from "@membership/client/api";
import { useChange } from "@/lib/query";

export const resultsQuery = queryOptions({
  queryKey: ["results"],
  queryFn: () => api.get<Results>("/results"),
});

export const dimensionQuery = (dimension: Dimension, round: string | undefined) =>
  queryOptions({
    queryKey: ["results", dimension, round ?? "latest"],
    queryFn: () => api.get<DimensionDetail>(`/results/dimensions/${dimension}`, { round }),
    // Changing the round keeps the page until the other one is there.
    placeholderData: (previous) => (previous?.dimension === dimension ? previous : undefined),
  });

export const useSetFocus = () =>
  useChange((dimensions: Dimension[]) => api.put("/results/focus", { dimensions }));
