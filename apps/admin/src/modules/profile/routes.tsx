import { createRoute } from "@tanstack/react-router";
import { appRoute } from "@/routes/app";
import { ProfilePage } from "./profile-page";

export const routes = [
  createRoute({ getParentRoute: () => appRoute, path: "/profile", component: ProfilePage }),
] as const;
