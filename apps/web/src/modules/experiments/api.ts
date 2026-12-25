import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import type {
  checkInSchema,
  Experiment,
  ExperimentList,
  finishRunSchema,
  Run,
  RunDetail,
  RunList,
  startRunSchema,
  updateRunSchema,
} from "@membership/shared/api/member";
import { api } from "@membership/client/api";
import { useChange } from "@/lib/query";

export const experimentsQuery = queryOptions({
  queryKey: ["experiments"],
  queryFn: () => api.get<ExperimentList>("/experiments"),
});
export const experimentQuery = (id: string) =>
  queryOptions({
    queryKey: ["experiments", id],
    queryFn: () => api.get<Experiment>(`/experiments/${id}`),
  });
export const runsQuery = queryOptions({ queryKey: ["runs"], queryFn: () => api.get<RunList>("/runs") });
export const runQuery = (id: string) =>
  queryOptions({ queryKey: ["runs", id], queryFn: () => api.get<RunDetail>(`/runs/${id}`) });

export const useStartRun = () =>
  useChange((input: z.infer<typeof startRunSchema>) => api.post<Run>("/runs", input));
export const useUpdateRun = (id: string) =>
  useChange((input: z.infer<typeof updateRunSchema>) => api.patch<RunDetail>(`/runs/${id}`, input));
export const useCheckIn = (id: string) =>
  useChange((input: z.infer<typeof checkInSchema>) => api.post<RunDetail>(`/runs/${id}/check-ins`, input));
export const useFinishRun = (id: string) =>
  useChange((input: z.infer<typeof finishRunSchema>) => api.post<RunDetail>(`/runs/${id}/finish`, input));

/** Ticks steps at once and takes the tick back when saving fails. One request at a time, in order. */
export function useStepsDone(id: string) {
  const client = useQueryClient();
  const { queryKey } = runQuery(id);
  return useMutation({
    scope: { id: `steps-${id}` },
    mutationFn: (stepsDone: number[]) => api.patch<RunDetail>(`/runs/${id}`, { stepsDone }),
    onMutate: async (stepsDone) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, (run) => run && { ...run, stepsDone });
    },
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
}
