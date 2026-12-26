import { queryOptions, useQuery } from "@tanstack/react-query";
import type { AppConfig, Me } from "@membership/shared/api/member";
import { api } from "@membership/client/api";

export const meQuery = queryOptions({
  queryKey: ["me"],
  // Quiet: the routes send people to the sign-in page themselves.
  queryFn: () => api.get<Me>("/me", undefined, { quiet: true }),
  staleTime: 60_000,
});

const configQuery = queryOptions({
  queryKey: ["config"],
  queryFn: () => api.get<AppConfig>("/config"),
  staleTime: Infinity,
});

/** The signed-in person. Only below the app route, which loads it first. */
export function useMe(): Me {
  return useQuery(meQuery).data!;
}

/** The person's organization. Only on pages behind `requireOrganization`. */
export const useOrganization = () => useMe().organization!;

/** Whether this person may change things: an active membership, and for some things the lead role. */
export function useMay() {
  const organization = useMe().organization;
  const change = organization?.state === "active";
  return { change, lead: change && organization.role === "lead" };
}

export function useConfig(): AppConfig {
  return useQuery(configQuery).data ?? { appName: "Twinebrook", adminUrl: "" };
}
