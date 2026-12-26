import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import type {
  AdminList,
  EmailIntegration,
  EmailSettings,
  newAdminSchema,
  Settings,
} from "@membership/shared/api/admin";
import type { AdminRole } from "@membership/shared/roles";
import { api } from "@membership/client/api";

export const adminsQuery = queryOptions({
  queryKey: ["admins", "list"],
  queryFn: ({ signal }) => api.get<AdminList>("/admins", undefined, { signal }),
});

export const settingsQuery = queryOptions({
  queryKey: ["settings"],
  queryFn: ({ signal }) => api.get<Settings>("/settings", undefined, { signal }),
});

export type AdminChange =
  | { type: "add"; admin: z.output<typeof newAdminSchema> }
  | { type: "role"; id: string; role: AdminRole }
  | { type: "remove"; id: string };

export function useChangeAdmins() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: AdminChange) =>
      change.type === "add"
        ? api.post<AdminList>("/admins", change.admin)
        : change.type === "role"
          ? api.patch<AdminList>(`/admins/${change.id}`, { role: change.role })
          : api.delete(`/admins/${change.id}`),
    // Includes the names for assigning items; "me", in case someone changed their own role.
    onSuccess: () =>
      Promise.all(["admins", "me", "log"].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}

export function useSaveSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: Settings) => api.put<Settings>("/settings", settings),
    onSuccess: (_result, settings) => {
      queryClient.setQueryData(settingsQuery.queryKey, settings);
      void queryClient.invalidateQueries({ queryKey: settingsQuery.queryKey });
    },
  });
}

export const emailQuery = queryOptions({
  queryKey: ["integrations", "email"],
  queryFn: ({ signal }) => api.get<EmailIntegration>("/integrations/email", undefined, { signal }),
});

/** Saves the settings; `null` goes back to those of the server. */
export function useChangeEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: EmailSettings | null) =>
      settings
        ? api.put<EmailIntegration>("/integrations/email", settings)
        : api.delete<EmailIntegration>("/integrations/email"),
    onSuccess: (result) => {
      queryClient.setQueryData(emailQuery.queryKey, result);
      void queryClient.invalidateQueries({ queryKey: ["log"] });
    },
  });
}

export function useTestEmail() {
  return useMutation({ mutationFn: () => api.post("/integrations/email/test") });
}
