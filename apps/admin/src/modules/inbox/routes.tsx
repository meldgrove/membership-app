import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { appRoute } from "@/routes/app";
import { inboxSearch } from "./filters";

const InboxPage = lazyRouteComponent(() => import("./inbox-page"), "InboxPage");

const inboxRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/inbox",
  validateSearch: inboxSearch,
  component: function InboxRoute() {
    const navigate = inboxRoute.useNavigate();
    return (
      <InboxPage
        search={inboxRoute.useSearch()}
        onSearch={(search) => void navigate({ search, replace: true })}
      />
    );
  },
});

export const routes = [inboxRoute] as const;
