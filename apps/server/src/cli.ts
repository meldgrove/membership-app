import { logToStderr } from "./log-target";

logToStderr();

const HELP = `Usage:
  cli create-superadmin <email> [name]   add the first superadmin, or make a person one
  cli demo                               fill an empty development database with invented data
`;

/** The operator command (docs/deployment.md). */
async function main([command, ...args]: string[]) {
  switch (command) {
    case "create-superadmin": {
      const { createSuperadmin } = await import("./cli/superadmin");
      return createSuperadmin(args);
    }
    case "demo": {
      const { createDemo } = await import("./cli/demo");
      return createDemo();
    }
    default:
      process.stdout.write(HELP);
      if (command && command !== "help") process.exitCode = 1;
  }
}

main(process.argv.slice(2))
  .then(async () => (await import("./db/client")).closeDb())
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
