/** Only an absolute path within the current app may follow sign-in. */
export function parseLocalPath(target: string | undefined) {
  if (!target?.startsWith("/") || target.startsWith("//") || /[\\\r\n\t]/.test(target)) return null;
  const { pathname, search, hash } = new URL(target, "https://example.org");
  // Resolving dot segments can turn a local path into a network reference.
  if (pathname.startsWith("//")) return null;
  return { pathname, search, hash };
}
