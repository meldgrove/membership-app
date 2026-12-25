import { createRoute, notFound } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@membership/client/api";
import { AppLayout } from "@/app/app-layout";
import { meQuery } from "@/hooks/use-me";
import { NotFound, RouteError, rootRoute } from "./root";

async function loadMe(queryClient: QueryClient) {
  try {
    return await queryClient.ensureQueryData(meQuery);
  } catch (error) {
    // The browser is on its way to the sign-in (main.tsx): show nothing until it is there.
    if (error instanceof ApiError && error.status === 401) return new Promise<never>(() => {});
    throw error;
  }
}

/** Everything that needs a session: loads the signed-in admin, then shows the frame. */
export const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  beforeLoad: async ({ context }) => {
    await loadMe(context.queryClient);
  },
  component: AppLayout,
  notFoundComponent: NotFound,
  errorComponent: RouteError,
});

/** Options of superadmin pages: others see "not found". The server checks too. */
export const superadminOnly = {
  beforeLoad: async ({ context }: { context: { queryClient: QueryClient } }) => {
    const me = await loadMe(context.queryClient);
    if (me.role !== "superadmin") throw notFound();
  },
  notFoundComponent: NotFound,
};
