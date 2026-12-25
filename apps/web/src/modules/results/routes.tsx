import { createRoute, lazyRouteComponent, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { dimensionSchema } from "@membership/shared/api/common";
import { organizationRoute } from "@/routes/app";

const resultsRoute = createRoute({
  getParentRoute: () => organizationRoute,
  path: "/results",
  component: lazyRouteComponent(() => import("./results-page"), "ResultsPage"),
});

export const dimensionRoute = createRoute({
  getParentRoute: () => organizationRoute,
  path: "/results/$dimension",
  params: {
    parse: ({ dimension }) => {
      const parsed = dimensionSchema.safeParse(dimension);
      if (!parsed.success) throw notFound();
      return { dimension: parsed.data };
    },
    stringify: ({ dimension }) => ({ dimension }),
  },
  validateSearch: z.object({ round: z.uuid().optional().catch(undefined) }),
  component: lazyRouteComponent(() => import("./dimension-page"), "DimensionPage"),
});

export const resultRoutes = [resultsRoute, dimensionRoute];
