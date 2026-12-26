import { queryOptions } from "@tanstack/react-query";
import type {
  Questionnaire,
  RoundList,
  RoundSummary,
  SavedAnswer,
  SubmitResult,
} from "@membership/shared/api/member";
import type { Answer } from "@membership/shared/scoring";
import { api } from "@membership/client/api";
import { useChange } from "@/lib/query";
import { beginAnswerRead } from "./answer-queue";

export const roundsQuery = queryOptions({
  queryKey: ["rounds"],
  queryFn: () => api.get<RoundList>("/rounds"),
});

export type LoadedQuestionnaire = Questionnaire & { read: number };

export const questionnaireQuery = (roundId: string) =>
  queryOptions({
    queryKey: ["rounds", roundId, "questionnaire"],
    queryFn: async (): Promise<LoadedQuestionnaire> => {
      const read = beginAnswerRead();
      const questionnaire = await api.get<Questionnaire>(`/rounds/${roundId}/questionnaire`);
      return { ...questionnaire, read };
    },
  });

export const saveAnswer = (roundId: string, statementId: string, value: Answer) =>
  api.put<SavedAnswer>(`/rounds/${roundId}/answers`, { statementId, value });

export const useStartRound = () => useChange(() => api.post<RoundSummary>("/rounds"));
export const useSubmit = (id: string) => useChange(() => api.post<SubmitResult>(`/rounds/${id}/submit`));
