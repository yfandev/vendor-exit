// Build the combined deploy folder:
//   1. Builds frontend/ (Vite + TypeScript flagship UI)
//   2. Runs tools/build.mjs for the Worker, machine program, and agent page
//   3. Copies frontend/dist into public/ to install the flagship homepage

import { execFileSync } from "node:child_process";
import { cp, readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const frontendDist = fileURLToPath(new URL("../frontend/dist/", import.meta.url));
const publicDir = fileURLToPath(new URL("../public/", import.meta.url));

execFileSync("npm", ["--prefix", "frontend", "run", "build"], { cwd: root, stdio: "inherit" });
execFileSync(process.execPath, ["tools/build.mjs"], { cwd: root, stdio: "inherit" });

await cp(frontendDist, publicDir, { recursive: true, force: true });

const expected = [
  "index.html",
  "assets",
  "worker.js",
  "machine-run.js",
  "agent.html",
  "agent/agent.js",
  "engine/api.js",
];

for (const rel of expected) {
  await stat(fileURLToPath(new URL(`../public/${rel}`, import.meta.url)));
}

const home = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
if (!home.includes('<div id="root"></div>')) throw new Error("The homepage is missing the flagship app.");

console.log("Built the flagship homepage and agent page into public/.");
