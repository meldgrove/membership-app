import { writeFile } from "node:fs/promises";
import type pg from "pg";
import { config } from "../config";
import { getPool } from "../db/client";
import { EMAIL_CHANNEL } from "../email/enqueue";
import { deliverDue } from "../email/deliver";
import { logger } from "../logger";
import { runJobs } from "./jobs";

const POLL_MS = 5_000;
const JOBS_EVERY_MS = 10 * 60_000;

export type Stop = () => Promise<void>;

/**
 * Sends emails (woken by NOTIFY, checking at least every five seconds) and
 * runs the scheduled jobs every ten minutes. Every job can run at any time and
 * more than once. Errors are logged and tried again, never thrown.
 */
export function startWorker(): Stop {
  const stopping = new AbortController();
  const { signal } = stopping;
  let wake: (() => void) | undefined;
  let listener: pg.PoolClient | undefined;

  const listen = async () => {
    // LISTEN keeps a connection for the worker's lifetime. With only one,
    // rely on polling so jobs, delivery and web requests can use it.
    if (listener || signal.aborted || config().DATABASE_POOL_SIZE === 1) return;
    const client = await getPool().connect();
    const drop = () => {
      if (listener !== client) return;
      listener = undefined;
      client.release(true);
    };
    listener = client;
    client.on("notification", () => wake?.());
    client.on("error", drop);
    try {
      await client.query(`listen ${EMAIL_CHANNEL}`);
    } catch (error) {
      drop();
      throw error;
    }
  };

  const attempt = async (task: string, run: () => Promise<unknown>) => {
    try {
      await run();
    } catch (error) {
      logger.error({ err: error, task }, "worker task failed");
    }
  };

  const loop = (async () => {
    let jobsAt = 0;
    while (!signal.aborted) {
      const heartbeat = config().WORKER_HEARTBEAT_FILE;
      if (heartbeat) await writeFile(heartbeat, "").catch(() => undefined);
      await attempt("listen", listen);
      if (Date.now() >= jobsAt) {
        jobsAt = Date.now() + JOBS_EVERY_MS;
        await attempt("jobs", runJobs);
      }
      await attempt("emails", () => deliverDue(signal));
      if (signal.aborted) break;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, POLL_MS);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      wake = undefined;
    }
  })();
  logger.info("worker started");

  return async () => {
    stopping.abort();
    wake?.();
    await loop;
    const client = listener;
    listener = undefined;
    client?.release(true);
  };
}
