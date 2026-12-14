// Build the combined deploy folder:
//   1. Builds frontend/ (Vite + TypeScript flagship UI)
//   2. Runs tools/build.mjs for the Worker and machine program
//   3. Copies the React homepage and signed-in agent into public/

import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const frontendDist = fileURLToPath(new URL("../frontend/dist/", import.meta.url));
const publicDir = fileURLToPath(new URL("../public/", import.meta.url));

execFileSync("npm", ["--prefix", "frontend", "run", "build"], { cwd: root, stdio: "inherit" });
execFileSync(process.execPath, ["tools/build.mjs"], { cwd: root, stdio: "inherit" });

await cp(frontendDist, publicDir, { recursive: true, force: true });

const companionDir = new URL("../cursor-extension/", import.meta.url);
const companionManifest = JSON.parse(await readFile(new URL("manifest.json", companionDir), "utf8"));
const publicKey = Buffer.from(companionManifest.key, "base64");
if (!publicKey.length) throw new Error("The Cursor companion has no public key.");
const alphabet = "abcdefghijklmnop";
const extensionId = createHash("sha256").update(publicKey).digest("hex").slice(0, 32)
  .replace(/./g, (hex) => alphabet[Number.parseInt(hex, 16)]);
const agentPage = new URL("../public/agent.html", import.meta.url);
const agentHtml = await readFile(agentPage, "utf8");
const marker = '<meta name="cursor-companion-id" content="" />';
if (!agentHtml.includes(marker)) throw new Error("The agent page is missing the Cursor companion ID marker.");
await writeFile(agentPage, agentHtml.replace(marker, '<meta name="cursor-companion-id" content="' + extensionId + '" />'));
await mkdir(new URL("../public/agent/", import.meta.url), { recursive: true });
execFileSync("zip", [
  "-Xq", fileURLToPath(new URL("../public/agent/vendor-exit-cursor.zip", import.meta.url)),
  "manifest.json", "background.js", "portal.js", "README.md",
], { cwd: companionDir, stdio: "inherit" });

const expected = [
  "index.html",
  "assets",
  "worker.js",
  "machine-run.js",
  "agent.html",
  "live.html",
  "agent/vendor-exit-cursor.zip",
  "replays/hatchwork-cancel-notte.mp4",
  "replays/hatchwork-cancel-poster.jpg",
  "replays/grok-cancel-notte.mp4",
  "replays/grok-cancel-poster.jpg",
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
