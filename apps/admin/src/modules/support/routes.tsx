import { createRoute } from "@tanstack/react-router";
import { appRoute } from "@/routes/app";
import { ThreadPage } from "./thread-page";

const threadRoute = createRoute({
  getParentRoute: () => appRoute,
  path: "/support/$id",
  component: function ThreadRoute() {
    const { id } = threadRoute.useParams();
    return <ThreadPage key={id} id={id} />;
  },
});

export const routes = [threadRoute] as const;
