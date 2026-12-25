import type { Admin } from "../auth/admin";
import type { Person } from "../auth/member";

/** Variables of a request to the membership app. */
export type MemberEnv = { Variables: { requestId: string; person: Person | null } };
/** Variables of a request to the admin app. */
export type AdminEnv = { Variables: { requestId: string; admin: Admin | null } };
export type AnyEnv = { Variables: { requestId: string } };
