import { queryOptions } from "@tanstack/react-query";
import type { Team } from "@membership/shared/api/member";
import type { MemberRole } from "@membership/shared/roles";
import { api } from "@membership/client/api";
import { useChange } from "@/lib/query";

export const teamQuery = queryOptions({ queryKey: ["team"], queryFn: () => api.get<Team>("/team") });

export const useInvite = () => useChange((emails: string[]) => api.post<Team>("/team", { emails }));
export const useResend = () => useChange((id: string) => api.post<Team>(`/team/${id}/resend`));
export const useSetRole = () =>
  useChange(({ id, role }: { id: string; role: MemberRole }) => api.patch<Team>(`/team/${id}`, { role }));
export const useRemove = () => useChange((id: string) => api.delete<Team>(`/team/${id}`));
