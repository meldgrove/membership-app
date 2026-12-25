import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { appRoute, superadminOnly } from "@/routes/app";
import { logSearch } from "./filters";

const LogPage = lazyRouteComponent(() => import("./log-page"), "LogPage");

const logRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/log",
  ...superadminOnly,
  validateSearch: logSearch,
  component: function LogRoute() {
    const navigate = logRoute.useNavigate();
    return (
      <LogPage
        search={logRoute.useSearch()}
        onSearch={(search) => void navigate({ search, replace: true })}
      />
    );
  },
});

export const routes = [logRoute] as const;
