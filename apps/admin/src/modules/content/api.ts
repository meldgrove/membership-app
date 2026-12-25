import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import type {
  AdminExperiment,
  AdminExperimentList,
  ExperimentInput,
  StatementList,
  statementSchema,
} from "@membership/shared/api/admin";
import type { Dimension } from "@membership/shared/dimensions";
import { api } from "@membership/client/api";

export type StatementInput = z.input<typeof statementSchema>;

export const statementsQuery = queryOptions({
  queryKey: ["content", "statements"],
  queryFn: ({ signal }) => api.get<StatementList>("/content/statements", undefined, { signal }),
});

export const experimentsQuery = queryOptions({
  queryKey: ["content", "experiments"],
  queryFn: ({ signal }) => api.get<AdminExperimentList>("/content/experiments", undefined, { signal }),
});

function useStatementMutation<T>(send: (input: T) => Promise<StatementList>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: (list) => queryClient.setQueryData(statementsQuery.queryKey, list),
  });
}

/** Creates a statement, or changes the one with `id`. */
export const useSaveStatement = (id?: string) =>
  useStatementMutation((input: StatementInput) =>
    id
      ? api.put<StatementList>(`/content/statements/${id}`, input)
      : api.post<StatementList>("/content/statements", input),
  );

export const useDeleteStatement = (id: string) =>
  useStatementMutation(() => api.delete<StatementList>(`/content/statements/${id}`));

/** The statements of one dimension in their order. */
export const inDimension = ({ statements }: StatementList, dimension: Dimension) =>
  statements.filter((statement) => statement.dimension === dimension).sort((a, b) => a.position - b.position);

/** Saves a new order; the list shows it at once. */
export function useOrderStatements(dimension: Dimension) {
  const queryClient = useQueryClient();
  const key = statementsQuery.queryKey;
  return useMutation({
    mutationFn: (ids: string[]) => api.put<StatementList>("/content/statements/order", { dimension, ids }),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData(key);
      queryClient.setQueryData(
        key,
        (list) =>
          list && {
            statements: list.statements.map((statement) =>
              statement.dimension === dimension
                ? { ...statement, position: ids.indexOf(statement.id) }
                : statement,
            ),
          },
      );
      return { before };
    },
    onError: (_error, _ids, context) => queryClient.setQueryData(key, context?.before),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function useSaveExperiment(id?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ExperimentInput) =>
      id
        ? api.put<AdminExperiment>(`/content/experiments/${id}`, input)
        : api.post<AdminExperiment>("/content/experiments", input),
    onSuccess: (experiment) => {
      queryClient.setQueryData(
        experimentsQuery.queryKey,
        (list) =>
          list && {
            experiments: list.experiments.some((entry) => entry.id === experiment.id)
              ? list.experiments.map((entry) => (entry.id === experiment.id ? experiment : entry))
              : [...list.experiments, experiment],
          },
      );
      void queryClient.invalidateQueries({ queryKey: experimentsQuery.queryKey });
    },
  });
}

export function useDeleteExperiment(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete(`/content/experiments/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: experimentsQuery.queryKey }),
  });
}
