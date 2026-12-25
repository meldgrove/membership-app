import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type { z } from "zod";
import type {
  adminInviteSchema,
  newOrganizationSchema,
  OrganizationDetail,
  OrganizationRow,
  updateOrganizationSchema,
} from "@membership/shared/api/admin";
import type { Page } from "@membership/shared/api/common";
import { api } from "@membership/client/api";
import { pageRange } from "@/lib/search";
import type { OrganizationSearch } from "./filters";

export const useOrganizations = (search: OrganizationSearch) => {
  const query = { q: search.q, state: search.state, ...pageRange(search.page) };
  return useQuery({
    queryKey: ["organizations", "list", query],
    queryFn: ({ signal }) => api.get<Page<OrganizationRow>>("/organizations", query, { signal }),
    placeholderData: keepPreviousData,
  });
};

/** Every organization's name, for filters. */
export const useOrganizationNames = () =>
  useQuery({
    queryKey: ["organizations", "names"],
    queryFn: () => api.get<Page<OrganizationRow>>("/organizations", { limit: 200 }),
    staleTime: 300_000,
    select: (page) => page.items.map(({ id, name }) => ({ value: id, label: name })),
  });

export const organizationQuery = (id: string) =>
  queryOptions({
    queryKey: ["organizations", "detail", id],
    queryFn: ({ signal }) => api.get<OrganizationDetail>(`/organizations/${id}`, undefined, { signal }),
  });

/** After a change to an organization or its people, everything that counts them is out of date. */
export async function refreshOrganizations(queryClient: QueryClient) {
  await Promise.all(
    ["organizations", "members", "dashboard", "analytics", "inbox", "log"].map((key) =>
      queryClient.invalidateQueries({ queryKey: [key] }),
    ),
  );
}

function useOrganizationMutation<T>(send: (input: T) => Promise<OrganizationDetail>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: (organization) => {
      queryClient.setQueryData(organizationQuery(organization.id).queryKey, organization);
      void refreshOrganizations(queryClient);
    },
  });
}

export const useCreateOrganization = () =>
  useOrganizationMutation((input: z.output<typeof newOrganizationSchema>) =>
    api.post<OrganizationDetail>("/organizations", input),
  );

export const useUpdateOrganization = (id: string) =>
  useOrganizationMutation((input: z.output<typeof updateOrganizationSchema>) =>
    api.patch<OrganizationDetail>(`/organizations/${id}`, input),
  );

export const useInvite = (id: string) =>
  useOrganizationMutation((input: z.output<typeof adminInviteSchema>) =>
    api.post<OrganizationDetail>(`/organizations/${id}/members`, input),
  );

export function useDeleteOrganization(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (confirmName: string) => api.delete(`/organizations/${id}`, { confirmName }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: organizationQuery(id).queryKey });
      void refreshOrganizations(queryClient);
    },
  });
}
