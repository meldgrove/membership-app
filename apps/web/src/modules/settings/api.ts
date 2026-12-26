import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import type { BackupCodes, Me, updateMeSchema } from "@membership/shared/api/member";
import { api } from "@membership/client/api";
import { meQuery } from "@/app/me";
import { authClient, AuthFailure, type AuthError } from "@/lib/auth-client";

export function useUpdateMe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (changes: z.infer<typeof updateMeSchema>) => api.patch<Me>("/me", changes),
    onSuccess: (me) => client.setQueryData(meQuery.queryKey, me),
  });
}

/** The result of a call of the auth client; its error is thrown, so that queries and mutations see it. */
export async function unwrap<T>(call: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await call;
  if (error) throw new AuthFailure(error as AuthError);
  return data as T;
}

export const createBackupCodes = () => api.post<BackupCodes>("/backup-codes");

export type Passkey = { id: string; name?: string; createdAt: Date | string };

const passkeysKey = ["passkeys"];
export const usePasskeys = () =>
  useQuery({
    queryKey: passkeysKey,
    queryFn: () => unwrap<Passkey[]>(authClient.$fetch("/passkey/list-user-passkeys", { method: "GET" })),
  });

/** After a change of the passkeys: the list, their number in `me`, and the task to add one. */
export function useRefreshPasskeys() {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [passkeysKey, meQuery.queryKey, ["home"]].map((queryKey) => client.invalidateQueries({ queryKey })),
    );
}
