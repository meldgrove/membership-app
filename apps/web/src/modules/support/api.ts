import { queryOptions } from "@tanstack/react-query";
import type { SupportThreadDetail, SupportThreadList } from "@membership/shared/api/member";
import { api } from "@membership/client/api";
import { useChange } from "@/lib/query";

export const supportQuery = queryOptions({
  queryKey: ["support"],
  queryFn: () => api.get<SupportThreadList>("/support"),
});
export const threadQuery = (id: string) =>
  queryOptions({
    queryKey: ["support", id],
    queryFn: () => api.get<SupportThreadDetail>(`/support/${id}`),
  });

export const useNewThread = () =>
  useChange((input: { subject: string; body: string }) => api.post<SupportThreadDetail>("/support", input));
export const useNewMessage = (id: string) =>
  useChange((body: string) => api.post<SupportThreadDetail>(`/support/${id}/messages`, { body }));
