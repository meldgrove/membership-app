/** What a person may do in their organization. */
export const MEMBER_ROLES = ["member", "lead"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

/** Access to the admin app. Superadmins also manage admins, settings and the log. */
export const ADMIN_ROLES = ["admin", "superadmin"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export function hasAdminRole(role: AdminRole | null | undefined, minimum: AdminRole): boolean {
  return Boolean(role) && ADMIN_ROLES.indexOf(role!) >= ADMIN_ROLES.indexOf(minimum);
}
