import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { organizationRoute } from "@/routes/app";

const supportRoute = createRoute({
  getParentRoute: () => organizationRoute,
  path: "/support",
  component: lazyRouteComponent(() => import("./support-page"), "SupportPage"),
});

export const threadRoute = createRoute({
  getParentRoute: () => organizationRoute,
  path: "/support/$id",
  component: lazyRouteComponent(() => import("./thread-page"), "ThreadPage"),
});

export const supportRoutes = [supportRoute, threadRoute];
