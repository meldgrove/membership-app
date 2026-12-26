import { parseLocalPath } from "@membership/shared/local-path";

/** Only paths of this app, never another address, and not back to the sign-in page. */
export function safeRedirect(target: string | undefined): string {
  const url = parseLocalPath(target);
  if (!url || url.pathname === "/sign-in") return "/";
  return url.pathname + url.search + url.hash;
}
