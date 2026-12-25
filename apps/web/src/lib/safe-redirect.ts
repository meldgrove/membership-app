/** Only paths of this app, never another address, and not back to the sign-in page. */
export function safeRedirect(target: string | undefined, origin = window.location.origin): string {
  if (!target?.startsWith("/") || target.includes("\\")) return "/";
  let url: URL;
  try {
    url = new URL(target, origin);
  } catch {
    return "/";
  }
  if (url.origin !== origin || url.pathname === "/sign-in") return "/";
  return url.pathname + url.search + url.hash;
}
