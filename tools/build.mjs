// Build the deploy folder.
//   public/               the static page, the engine and the machine program
//   public/worker.js      the bundled Worker: sign-in, admin page, vendor pages, API, D1
//   manifest.json         what Sites deploys

import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const out = new URL("../public/", import.meta.url);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(new URL("../app/", import.meta.url), out, { recursive: true });
await cp(new URL("../engine/", import.meta.url), new URL("../public/engine/", import.meta.url), { recursive: true });

// The host redirects folder index files, so the agent page is one file.
await rename(new URL("../public/agent/index.html", import.meta.url), new URL("../public/agent.html", import.meta.url));

// The base build serves the agent as a fallback homepage. The combined build
// overwrites this index with the React homepage. The old demo stays in the Worker.
await cp(new URL("../public/agent.html", import.meta.url), new URL("../public/index.html", import.meta.url));

const ui = await readFile(new URL("../public/ui.js", import.meta.url), "utf8");
await writeFile(new URL("../public/ui.js", import.meta.url), ui.replace("../engine/api.js", "./engine/api.js"));

// Public OAuth client IDs are safe to embed at build time; client secrets stay
// in per-environment secrets.
const clientId = process.env.GITHUB_CLIENT_ID || "";
const googleClientId = process.env.GOOGLE_CLIENT_ID || "";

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
    `--define:__GOOGLE_CLIENT_ID__=${JSON.stringify(googleClientId)}`,
    "--outfile=public/worker.js",
  ],
  { cwd: new URL("../", import.meta.url), stdio: "inherit" },
);

// The agent's run happens inside a Smol machine. That machine fetches this
// bundled program, so the code in the machine is the code in this deploy.
execFileSync(
  "npx",
  [
    "--yes",
    "esbuild",
    "runner/machine-run.mjs",
    "--bundle",
    "--format=esm",
    "--platform=node",
    "--target=node20",
    "--outfile=public/machine-run.js",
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
if (!worker.includes("/auth/google")) throw new Error("The worker bundle has no Google sign-in route.");
if (!worker.includes("bench run and the stops")) throw new Error("The worker bundle has no admin page.");
if (!worker.includes("api.notte.cc")) throw new Error("The worker bundle has no Notte call.");
if (!worker.includes("api.smolmachines.com")) throw new Error("The worker bundle has no Smol call.");
if (!worker.includes("Pay invoice")) throw new Error("The worker bundle has no vendor page.");
if (!home.includes("gh-button")) throw new Error("The homepage is not the agent page.");
if (built.includes("demo.html")) throw new Error("The admin page leaked into the public assets.");
if (!built.includes("machine-run.js")) throw new Error("The machine program was not built.");
const machineProgram = await readFile(new URL("../public/machine-run.js", import.meta.url), "utf8");
if (!machineProgram.includes("runScenario")) throw new Error("The machine program does not run the agent.");

console.log(
  `built ok: worker ${Math.round(worker.length / 1024)} KiB, ${built.length} entries in public/, agent page ready`,
);
