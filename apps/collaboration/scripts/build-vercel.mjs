import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outfile = path.join(appRoot, "api", "collab.js");

await rm(outfile, { force: true });
await mkdir(path.dirname(outfile), { recursive: true });

await build({
  absWorkingDir: appRoot,
  entryPoints: [path.join(appRoot, "vercel", "collab.ts")],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: false,
  // Optional native accelerators that are not installed.
  external: ["pg-native", "bufferutil", "utf-8-validate"],
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
});
