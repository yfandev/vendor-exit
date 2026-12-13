// Build the deploy folder.
//   public/           the static page and the engine
//   public/worker.js  the bundled Worker: GitHub sign-in, admin page, API and D1
//   manifest.json     what Sites deploys

import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const root = new URL("../", import.meta.url);
const out = new URL("../public/", import.meta.url);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(new URL("../app/", import.meta.url), out, { recursive: true });
await cp(new URL("../engine/", import.meta.url), new URL("../public/engine/", import.meta.url), { recursive: true });

// The host redirects folder index files, so the agent page is one file.
await rename(new URL("../public/agent/index.html", import.meta.url), new URL("../public/agent.html", import.meta.url));

// The agent page is the homepage. The old demo page stays in admin/ and is
// bundled into the Worker, so it never lands in the public assets.
await cp(new URL("../public/agent.html", import.meta.url), new URL("../public/index.html", import.meta.url));

const ui = await readFile(new URL("../public/ui.js", import.meta.url), "utf8");
await writeFile(new URL("../public/ui.js", import.meta.url), ui.replace("../engine/api.js", "./engine/api.js"));

// A GitHub client ID is public, so the build writes it in once for every
// environment. Only the client secret stays a per-environment secret.
const clientId = process.env.GITHUB_CLIENT_ID || "";

execFileSync(
  "npx",
  [
    "--yes",
    "esbuild",
    "worker/index.mjs",
    "--bundle",
    "--format=esm",
    "--platform=neutral",
    "--target=es2022",
    "--loader:.html=text",
    `--define:__GITHUB_CLIENT_ID__=${JSON.stringify(clientId)}`,
    "--outfile=public/worker.js",
  ],
  { cwd: new URL("../", import.meta.url), stdio: "inherit" },
);

await writeFile(
  new URL("../manifest.json", import.meta.url),
  JSON.stringify(
    {
      entrypoint: "worker.js",
      compatibilityDate: "2026-12-01",
      modules: [{ name: "worker.js", type: "esm", path: "public/worker.js" }],
      assetsDirectory: "public",
      spa: false,
    },
    null,
    2,
  ) + "\n",
);

// Check the output instead of describing it.
const worker = await readFile(new URL("../public/worker.js", import.meta.url), "utf8");
const home = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const built = await readdir(out);

if (!worker.includes("/auth/github")) throw new Error("The worker bundle has no sign-in route.");
if (!worker.includes("bench run and the stops")) throw new Error("The worker bundle has no admin page.");
if (!home.includes("gh-button")) throw new Error("The homepage is not the agent page.");
if (built.includes("demo.html")) throw new Error("The admin page leaked into the public assets.");

console.log(
  `built ok: worker ${Math.round(worker.length / 1024)} KiB, ${built.length} entries in public/, homepage is the agent page`,
);
void root;
