import { createRoute } from "@tanstack/react-router";
import { appRoute } from "@/routes/app";
import { organizationSearch } from "./filters";
import { OrganizationPage } from "./organization-page";
import { OrganizationsPage } from "./organizations-page";

const organizationsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/organizations",
  validateSearch: organizationSearch,
  component: function OrganizationsRoute() {
    const navigate = organizationsRoute.useNavigate();
    return (
      <OrganizationsPage
        search={organizationsRoute.useSearch()}
        onSearch={(search) => void navigate({ search, replace: true })}
      />
    );
  },
});

const organizationRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/organizations/$id",
  component: function OrganizationRoute() {
    const { id } = organizationRoute.useParams();
    return <OrganizationPage key={id} id={id} />;
  },
});

export const routes = [organizationsRoute, organizationRoute] as const;
