// Creates the database membership_e2e, applies the migrations and adds the demo data.
import { execFileSync } from "node:child_process";
import pg from "pg";

const url = new URL(process.env.DATABASE_URL);
if (url.pathname !== "/membership_e2e") throw new Error("This drops the database: use membership_e2e only.");
const client = new pg.Client({
  connectionString: Object.assign(new URL(url), { pathname: "/postgres" }).href,
});
await client.connect();
await client.query("drop database if exists membership_e2e with (force)");
await client.query("create database membership_e2e");
await client.end();

const run = (args, env) =>
  execFileSync(process.execPath, args, { env: { ...process.env, ...env }, stdio: "inherit" });
run(["apps/server/dist/main.mjs"], { APP_ROLE: "migrate" });
run(["apps/server/dist/cli.mjs", "demo"]);
