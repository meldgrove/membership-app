import { createRoute } from "@tanstack/react-router";
import { appRoute, superadminOnly } from "@/routes/app";
import { logSearch } from "./filters";
import { LogPage } from "./log-page";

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
