import { createRoute, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { DIMENSIONS } from "@membership/shared/dimensions";
import { organizationRoute } from "@/routes/app";

export const experimentsRoute = createRoute({
  getParentRoute: () => organizationRoute,
  path: "/experiments",
  validateSearch: z.object({ dimension: z.enum(DIMENSIONS).optional().catch(undefined) }),
  component: lazyRouteComponent(() => import("./experiments-page"), "ExperimentsPage"),
});

export const experimentRoute = createRoute({
  getParentRoute: () => organizationRoute,
  path: "/experiments/$id",
  component: lazyRouteComponent(() => import("./experiment-page"), "ExperimentPage"),
});

const runsRoute = createRoute({
  getParentRoute: () => organizationRoute,
  path: "/experiments/runs",
  beforeLoad: () => {
    throw redirect({ to: "/experiments", replace: true });
  },
});

export const runRoute = createRoute({
  getParentRoute: () => organizationRoute,
  path: "/experiments/runs/$id",
  component: lazyRouteComponent(() => import("./run-page"), "RunPage"),
});

export const experimentRoutes = [experimentsRoute, experimentRoute, runsRoute, runRoute];
