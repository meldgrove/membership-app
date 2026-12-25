import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { setUnauthorizedHandler } from "@membership/client/api";
import { queryClient } from "@/lib/query";
import { startSignIn } from "@/lib/session";
import { router } from "@/router";
import "./styles.css";

setUnauthorizedHandler(() => startSignIn());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
