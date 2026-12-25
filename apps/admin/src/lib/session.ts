import type { QueryClient } from "@tanstack/react-query";

let leaving = false;

/** Leaves for the membership app, where people sign in; the server brings them back to `path`. */
export function startSignIn(path = window.location.pathname + window.location.search) {
  if (leaving) return;
  leaving = true;
  window.location.assign(`/api/auth/start?redirect=${encodeURIComponent(path)}`);
}

export async function signOut(queryClient: QueryClient) {
  const response = await fetch("/api/auth/sign-out", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw new Error("Signing out failed");
  // Nobody should come back to the data with the browser's back button.
  queryClient.clear();
  window.location.assign("/signed-out");
}
