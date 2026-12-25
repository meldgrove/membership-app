import { createRouter } from "@tanstack/react-router";
import { LoadingState } from "@meldgrove/ui/states";
import { ErrorView } from "@/components/parts";
import { queryClient } from "@/lib/query";
import { checkRoutes } from "@/modules/check/routes";
import { experimentRoutes } from "@/modules/experiments/routes";
import { homeRoutes } from "@/modules/home/routes";
import { resultRoutes } from "@/modules/results/routes";
import { settingsRoutes } from "@/modules/settings/routes";
import { supportRoutes } from "@/modules/support/routes";
import { teamRoutes } from "@/modules/team/routes";
import { adminSignInRoute } from "@/routes/admin-sign-in";
import { appRoute, organizationRoute } from "@/routes/app";
import { rootRoute } from "@/routes/root";
import { signInRoute } from "@/routes/sign-in";

const routeTree = rootRoute.addChildren([
  signInRoute,
  adminSignInRoute,
  appRoute.addChildren([
    ...homeRoutes,
    ...settingsRoutes,
    organizationRoute.addChildren([
      ...checkRoutes,
      ...resultRoutes,
      ...experimentRoutes,
      ...teamRoutes,
      ...supportRoutes,
    ]),
  ]),
]);

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  defaultPendingComponent: () => <LoadingState />,
  defaultErrorComponent: ({ error, reset }) => <ErrorView error={error} onRetry={reset} />,
  scrollRestoration: true,
});
