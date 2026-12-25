import { createRouter, type RouterHistory } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { LoadingState } from "@meldgrove/ui/states";
import { queryClient } from "@/lib/query";
import { appRoutes } from "@/modules";
import { appRoute } from "@/routes/app";
import { signedOutRoute, signInFailedRoute } from "@/routes/outside";
import { rootRoute } from "@/routes/root";

const routeTree = rootRoute.addChildren([signedOutRoute, signInFailedRoute, appRoute.addChildren(appRoutes)]);

/** The app's router; tests pass a memory history and their own query client. */
export function createAppRouter(options: { history?: RouterHistory; queryClient?: QueryClient } = {}) {
  return createRouter({
    routeTree,
    history: options.history,
    context: { queryClient: options.queryClient ?? queryClient },
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: () => <LoadingState />,
    scrollRestoration: true,
  });
}

export const router = createAppRouter();
