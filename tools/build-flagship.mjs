// Build the combined deploy folder:
//   1. Runs tools/build.mjs (worker.js, agent.html, agent/, engine/, manifest.json)
//   2. Builds frontend/ (Vite + TypeScript flagship UI)
//   3. Copies frontend/dist/* into public/ while preserving worker.js and /agent

import { execFileSync } from "node:child_process";
import { cp, readdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const frontendDist = fileURLToPath(new URL("../frontend/dist/", import.meta.url));
const publicDir = fileURLToPath(new URL("../public/", import.meta.url));

execFileSync("node", ["tools/build.mjs"], { cwd: root, stdio: "inherit" });
execFileSync("npm", ["--prefix", "frontend", "run", "build"], { cwd: root, stdio: "inherit" });

await cp(frontendDist, publicDir, { recursive: true, force: true });

const expected = [
  "index.html",
  "assets",
  "worker.js",
  "agent.html",
  "agent/agent.js",
  "engine/api.js",
];

for (const rel of expected) {
  await stat(fileURLToPath(new URL(`../public/${rel}`, import.meta.url)));
}

const rootEntries = await readdir(publicDir);
console.log(`built flagship bundle into public/: ${rootEntries.sort().join(", ")}`);
