import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { readFile } from "node:fs/promises";
import path from "node:path";

/** A built web app: hashed assets, and index.html for every page. */
export function webApp(root: string) {
  const relativeRoot = path.relative(process.cwd(), root) || ".";
  const app = new Hono();
  app.use(
    "/assets/*",
    serveStatic({
      root: relativeRoot,
      onFound: (_path, c) => {
        c.header("cache-control", "public, max-age=31536000, immutable");
      },
    }),
  );
  app.use("/favicon.svg", serveStatic({ root: relativeRoot }));
  let indexHtml: string | undefined;
  app.get("*", async (c) => {
    if (!c.req.header("accept")?.includes("text/html")) return c.notFound();
    try {
      indexHtml ??= await readFile(path.join(root, "index.html"), "utf8");
    } catch {
      return c.text("The web app is not built. Run `npm run build` or use the Vite dev server.", 503);
    }
    c.header("cache-control", "no-cache");
    return c.html(indexHtml);
  });
  return app;
}
