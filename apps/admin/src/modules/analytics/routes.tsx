import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { appRoute } from "@/routes/app";
import { PERIODS } from "./filters";

const AnalyticsPage = lazyRouteComponent(() => import("./analytics-page"), "AnalyticsPage");

const DEFAULT_PERIOD = 6;

const analyticsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/analytics",
  validateSearch: z.object({ months: z.literal(PERIODS).optional().catch(undefined) }),
  component: function AnalyticsRoute() {
    const navigate = analyticsRoute.useNavigate();
    return (
      <AnalyticsPage
        months={analyticsRoute.useSearch().months ?? DEFAULT_PERIOD}
        onMonths={(months) =>
          void navigate({ search: { months: months === DEFAULT_PERIOD ? undefined : months }, replace: true })
        }
      />
    );
  },
});

export const routes = [analyticsRoute] as const;
