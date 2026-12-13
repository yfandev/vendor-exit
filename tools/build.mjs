// Build the public folder: app + engine, with imports rewritten for the root.
// The output runs on a static host with no Node server.

import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const out = new URL("../public/", import.meta.url);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(new URL("../app/", import.meta.url), out, { recursive: true });
await cp(new URL("../engine/", import.meta.url), new URL("../public/engine/", import.meta.url), { recursive: true });

const ui = await readFile(new URL("../public/ui.js", import.meta.url), "utf8");
await writeFile(new URL("../public/ui.js", import.meta.url), ui.replace("../engine/api.js", "./engine/api.js"));

await writeFile(
  new URL("../public/worker.js", import.meta.url),
  `export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
`,
);

const files = ["index.html", "styles.css", "ui.js", "engine/api.js", "engine/world.js", "engine/scenarios.js", "engine/stops.js", "engine/rules.js", "engine/agent.js", "engine/grader.js", "engine/learn.js"];
console.log(`built ${files.length} files into public/`);
void root;
