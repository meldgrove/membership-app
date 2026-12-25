import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createQueryClient } from "@membership/client/query";

export const queryClient = createQueryClient();

/** A change on the server. Everything shown is loaded again before it counts as done. */
export function useChange<TData = unknown, TVariables = void>(
  mutationFn: (variables: TVariables) => Promise<TData>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "config" }),
  });
}
