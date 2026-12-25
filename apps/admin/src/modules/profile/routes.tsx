import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { appRoute } from "@/routes/app";

const ProfilePage = lazyRouteComponent(() => import("./profile-page"), "ProfilePage");

export const routes = [
  createRoute({ getParentRoute: () => appRoute, path: "/profile", component: ProfilePage }),
] as const;
