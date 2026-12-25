import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { AdminThread } from "@membership/shared/api/admin";
import { api } from "@membership/client/api";

export const threadQuery = (id: string) =>
  queryOptions({
    queryKey: ["support", id],
    queryFn: ({ signal }) => api.get<AdminThread>(`/support/${id}`, undefined, { signal }),
    refetchInterval: 60_000,
  });

function useThreadMutation<T>(id: string, send: (input: T) => Promise<AdminThread>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: (thread) => {
      queryClient.setQueryData(threadQuery(id).queryKey, thread);
      for (const key of ["inbox", "dashboard", "organizations"])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
}

export const useReply = (id: string) =>
  useThreadMutation(id, (body: string) => api.post<AdminThread>(`/support/${id}/messages`, { body }));

export const useSetThreadStatus = (id: string) =>
  useThreadMutation(id, (status: AdminThread["status"]) =>
    api.patch<AdminThread>(`/support/${id}`, { status }),
  );
