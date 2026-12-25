import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { organizationRoute } from "@/routes/app";

export const teamRoutes = [
  createRoute({
    getParentRoute: () => organizationRoute,
    path: "/team",
    component: lazyRouteComponent(() => import("./team-page"), "TeamPage"),
  }),
];
