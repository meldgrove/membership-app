import type { AnyRoute } from "@tanstack/react-router";
import { routes as analytics } from "./analytics/routes";
import { routes as content } from "./content/routes";
import { routes as dashboard } from "./dashboard/routes";
import { routes as inbox } from "./inbox/routes";
import { routes as log } from "./log/routes";
import { routes as members } from "./members/routes";
import { routes as organizations } from "./organizations/routes";
import { routes as profile } from "./profile/routes";
import { routes as settings } from "./settings/routes";
import { routes as support } from "./support/routes";

/** The routes of every module, shown inside the frame. */
export const appRoutes: AnyRoute[] = [
  ...dashboard,
  ...inbox,
  ...support,
  ...organizations,
  ...members,
  ...analytics,
  ...content,
  ...log,
  ...settings,
  ...profile,
];
