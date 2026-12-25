import { createRoute } from "@tanstack/react-router";
import { appRoute } from "@/routes/app";
import { memberSearch } from "./filters";
import { MembersPage } from "./members-page";

const membersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/members",
  validateSearch: memberSearch,
  component: function MembersRoute() {
    const navigate = membersRoute.useNavigate();
    return (
      <MembersPage
        search={membersRoute.useSearch()}
        onSearch={(search) => void navigate({ search, replace: true })}
      />
    );
  },
});

export const routes = [membersRoute] as const;
