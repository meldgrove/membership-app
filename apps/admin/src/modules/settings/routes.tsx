import { createRoute, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { appRoute, superadminOnly } from "@/routes/app";

const AdminsPage = lazyRouteComponent(() => import("./admins-page"), "AdminsPage");
const RoundSettingsPage = lazyRouteComponent(() => import("./rounds-page"), "RoundSettingsPage");
const IntegrationsPage = lazyRouteComponent(() => import("./integrations-page"), "IntegrationsPage");

export const routes = [
  createRoute({
    getParentRoute: () => appRoute,
    path: "/settings",
    beforeLoad: () => {
      throw redirect({ to: "/profile", replace: true });
    },
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: "/settings/admins",
    ...superadminOnly,
    component: AdminsPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: "/settings/rounds",
    ...superadminOnly,
    component: RoundSettingsPage,
  }),
  createRoute({
    getParentRoute: () => appRoute,
    path: "/settings/integrations",
    ...superadminOnly,
    component: IntegrationsPage,
  }),
] as const;
