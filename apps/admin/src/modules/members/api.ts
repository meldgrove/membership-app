import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MemberRow } from "@membership/shared/api/admin";
import type { Page } from "@membership/shared/api/common";
import type { MemberRole } from "@membership/shared/roles";
import { api } from "@membership/client/api";
import { pageRange } from "@/lib/search";
import { refreshOrganizations } from "@/modules/organizations/api";
import type { MemberSearch } from "./filters";

export const useMembers = ({ page, ...filters }: MemberSearch) => {
  const query = { ...filters, ...pageRange(page) };
  return useQuery({
    queryKey: ["members", query],
    queryFn: ({ signal }) => api.get<Page<MemberRow>>("/members", query, { signal }),
    placeholderData: keepPreviousData,
  });
};

export function useMemberActions(id: string) {
  const queryClient = useQueryClient();
  const onSuccess = () => refreshOrganizations(queryClient);
  return {
    setRole: useMutation({
      mutationFn: (role: MemberRole) => api.patch<MemberRow>(`/members/${id}`, { role }),
      onSuccess,
    }),
    resend: useMutation({ mutationFn: () => api.post(`/members/${id}/resend`), onSuccess }),
    remove: useMutation({ mutationFn: () => api.delete(`/members/${id}`), onSuccess }),
  };
}
