// Build the combined deploy folder:
//   1. Builds frontend/ (Vite + TypeScript flagship UI)
//   2. Runs tools/build.mjs for the Worker and machine program
//   3. Copies the React homepage and signed-in agent into public/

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
  "live.html",
  "engine/api.js",
];

for (const rel of expected) {
  await stat(fileURLToPath(new URL(`../public/${rel}`, import.meta.url)));
}

for (const page of ["index.html", "agent.html", "live.html"]) {
  const html = await readFile(new URL(`../public/${page}`, import.meta.url), "utf8");
  const entry = html.match(/<script[^>]*type="module"[^>]*src="([^"]+)"/)?.[1];
  if (!html.includes('<div id="root"></div>') || !entry?.startsWith("./assets/")) {
    throw new Error(`The React entry for ${page} is missing.`);
  }
  await stat(new URL(`../public/${entry}`, import.meta.url));
}

console.log("Built the React homepage and signed-in agent into public/.");
