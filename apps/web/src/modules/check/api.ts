import { queryOptions } from "@tanstack/react-query";
import type {
  Questionnaire,
  RoundList,
  RoundSummary,
  SavedAnswer,
  SubmitResult,
} from "@membership/shared/api/member";
import { api } from "@membership/client/api";
import { useChange } from "@/lib/query";
import type { Answer } from "./answer-queue";

export const roundsQuery = queryOptions({
  queryKey: ["rounds"],
  queryFn: () => api.get<RoundList>("/rounds"),
});

export const questionnaireQuery = (roundId: string) =>
  queryOptions({
    queryKey: ["rounds", roundId, "questionnaire"],
    queryFn: () => api.get<Questionnaire>(`/rounds/${roundId}/questionnaire`),
  });

export const saveAnswer = (roundId: string, statementId: string, value: Answer) =>
  api.put<SavedAnswer>(`/rounds/${roundId}/answers`, { statementId, value });

export const useStartRound = () => useChange(() => api.post<RoundSummary>("/rounds"));
export const useCloseRound = () => useChange((id: string) => api.post<RoundSummary>(`/rounds/${id}/close`));
export const useSubmit = (id: string) => useChange(() => api.post<SubmitResult>(`/rounds/${id}/submit`));
