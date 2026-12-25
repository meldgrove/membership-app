import type { OrganizationState } from "@membership/shared/api/member";
import { today } from "./dates";

/** A membership runs until the end of its last day. */
export function organizationState(
  organization: { paused: boolean; membershipEnd: string | null },
  day = today(),
): OrganizationState {
  if (organization.membershipEnd && organization.membershipEnd < day) return "ended";
  return organization.paused ? "paused" : "active";
}
