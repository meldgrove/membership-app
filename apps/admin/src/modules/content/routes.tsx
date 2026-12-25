import { createRoute, redirect } from "@tanstack/react-router";
import { appRoute } from "@/routes/app";
import { ExperimentPage } from "./experiment-page";
import { ExperimentsPage } from "./experiments-page";
import { experimentSearch } from "./filters";
import { StatementsPage } from "./statements-page";

const contentRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/content",
  beforeLoad: () => {
    throw redirect({ to: "/content/statements", replace: true });
  },
});

const statementsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/content/statements",
  component: StatementsPage,
});

const experimentsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/content/experiments",
  validateSearch: experimentSearch,
  component: function ExperimentsRoute() {
    const navigate = experimentsRoute.useNavigate();
    return (
      <ExperimentsPage
        search={experimentsRoute.useSearch()}
        onSearch={(search) => void navigate({ search, replace: true })}
      />
    );
  },
});

const newExperimentRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/content/experiments/new",
  component: () => <ExperimentPage key="new" />,
});

const experimentRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/content/experiments/$id",
  component: function ExperimentRoute() {
    const { id } = experimentRoute.useParams();
    return <ExperimentPage key={id} id={id} />;
  },
});

export const routes = [
  contentRoute,
  statementsRoute,
  experimentsRoute,
  newExperimentRoute,
  experimentRoute,
] as const;
