import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { setUnauthorizedHandler } from "@membership/client/api";
import { queryClient } from "@/lib/query";
import { router } from "@/router";
import "./styles.css";

// A 401 anywhere means the session ended: show the sign-in page, then come back.
setUnauthorizedHandler(() => {
  const { pathname, search } = window.location;
  if (pathname === "/sign-in") return;
  void router.navigate({ to: "/sign-in", search: { redirect: pathname + search }, ignoreBlocker: true });
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
