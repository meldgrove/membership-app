import { createRoute, redirect } from "@tanstack/react-router";
import { ApiError } from "@membership/client/api";
import { AppLayout } from "@/app/app-layout";
import { meQuery } from "@/app/me";
import { rootRoute } from "./root";

/** The signed-in app. Loads the person first and sends everyone else to the sign-in page. */
export const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  beforeLoad: async ({ context, location }) => {
    try {
      return { me: await context.queryClient.ensureQueryData(meQuery) };
    } catch (error) {
      if (error instanceof ApiError && error.status === 401)
        throw redirect({ to: "/sign-in", search: { redirect: location.href } });
      throw error;
    }
  },
  component: AppLayout,
});

/** Pages about an organization. An admin without one only has the start page and settings. */
export const organizationRoute = createRoute({
  getParentRoute: () => appRoute,
  id: "organization",
  beforeLoad: ({ context }) => {
    if (!context.me.organization) throw redirect({ to: "/", replace: true });
  },
});
