import { serve } from "@hono/node-server";
import { config } from "./config";
import { ensureDefaults } from "./content/defaults";
import { closeDb } from "./db/client";
import { runMigrations } from "./db/migrate";
import { createApp } from "./http/app";
import { logger } from "./logger";
import { startWorker, type Stop } from "./worker";

/** One entry point for every process; APP_ROLE selects what runs (config.ts). */
async function main() {
  const { APP_ROLE: role, PORT, HOST, APP_URL, ADMIN_URL } = config();
  if (role === "migrate") {
    await runMigrations();
    await ensureDefaults();
    await closeDb();
    return;
  }
  const stops: Stop[] = [];
  if (role === "all" || role === "web") {
    const server = serve({ fetch: createApp().fetch, port: PORT, hostname: HOST }, (info) => {
      logger.info({ port: info.port, app: APP_URL, admin: ADMIN_URL }, "web apps listening");
    });
    stops.push(() => new Promise((resolve) => server.close(() => resolve())));
  }
  if (role === "all" || role === "worker") stops.push(startWorker());

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, "shutting down");
    // Open keep-alive connections must not hold up a restart.
    setTimeout(() => process.exit(0), 10_000).unref();
    await Promise.allSettled(stops.map((run) => run()));
    await closeDb();
    process.exit(0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, "startup failed");
  process.exit(1);
});
