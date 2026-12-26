import type { Hono } from "hono";
import type { AdminEnv, MemberEnv } from "../http/env";
import adminAccount from "./admin/account";
import admins from "./admin/admins";
import analytics from "./admin/analytics";
import content from "./admin/content";
import dashboard from "./admin/dashboard";
import inbox from "./admin/inbox";
import integrations from "./admin/integrations";
import log from "./admin/log";
import members from "./admin/members";
import organizations from "./admin/organizations";
import settings from "./admin/settings";
import adminSupport from "./admin/support";
import account from "./member/account";
import experiments from "./member/experiments";
import home from "./member/home";
import passkeys from "./member/passkeys";
import results from "./member/results";
import rounds from "./member/rounds";
import runs from "./member/runs";
import support from "./member/support";
import team from "./member/team";

/** Routers of the membership app, below /api/v1. */
export const MEMBER_MODULES: Hono<MemberEnv>[] = [
  account,
  passkeys,
  home,
  rounds,
  results,
  experiments,
  runs,
  team,
  support,
];

/** Routers of the admin app, below /api/v1. */
export const ADMIN_MODULES: Hono<AdminEnv>[] = [
  adminAccount,
  dashboard,
  inbox,
  adminSupport,
  organizations,
  members,
  analytics,
  log,
  content,
  settings,
  integrations,
  admins,
];
