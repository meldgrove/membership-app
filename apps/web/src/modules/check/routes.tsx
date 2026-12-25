import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { DIMENSIONS } from "@membership/shared/dimensions";
import { organizationRoute } from "@/routes/app";

const checkRoute = createRoute({
  getParentRoute: () => organizationRoute,
  path: "/check",
  component: lazyRouteComponent(() => import("./check-page"), "CheckPage"),
});

export const questionnaireRoute = createRoute({
  getParentRoute: () => organizationRoute,
  path: "/check/$roundId",
  validateSearch: z.object({
    step: z
      .enum(["intro", ...DIMENSIONS, "review"])
      .optional()
      .catch(undefined),
  }),
  component: lazyRouteComponent(() => import("./questionnaire-page"), "QuestionnairePage"),
});

export const checkRoutes = [checkRoute, questionnaireRoute];
