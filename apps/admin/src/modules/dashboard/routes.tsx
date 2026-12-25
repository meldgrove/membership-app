import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { appRoute } from "@/routes/app";

const DashboardPage = lazyRouteComponent(() => import("./dashboard-page"), "DashboardPage");

export const routes = [
  createRoute({ getParentRoute: () => appRoute, path: "/", component: DashboardPage }),
] as const;
