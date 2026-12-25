import { createRoute } from "@tanstack/react-router";
import { appRoute } from "@/routes/app";
import { DashboardPage } from "./dashboard-page";

export const routes = [
  createRoute({ getParentRoute: () => appRoute, path: "/", component: DashboardPage }),
] as const;
