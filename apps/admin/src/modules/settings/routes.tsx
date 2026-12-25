import { createRoute, redirect } from "@tanstack/react-router";
import { appRoute, superadminOnly } from "@/routes/app";
import { AdminsPage } from "./admins-page";
import { RoundSettingsPage } from "./rounds-page";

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
] as const;
