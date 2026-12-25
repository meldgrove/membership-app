// Bundles the server into dist/main.mjs and the operator command into
// dist/cli.mjs. npm dependencies stay external; the workspace package is bundled.
import { build } from "esbuild";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));

await rm(path.join(root, "dist"), { recursive: true, force: true });
await build({
  entryPoints: { main: path.join(root, "src/main.ts"), cli: path.join(root, "src/cli.ts") },
  outdir: path.join(root, "dist"),
  outExtension: { ".js": ".mjs" },
  splitting: true,
  chunkNames: "chunks/[name]-[hash]",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node26",
  external: Object.keys(pkg.dependencies).filter((name) => !name.startsWith("@membership/")),
  sourcemap: true,
  logLevel: "info",
});
