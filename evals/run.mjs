// Run the learning group, then score the checking group before and after.
// Writes evals/results.json and prints the table the judges see.

import { mkdirSync, writeFileSync } from "node:fs";
import { runDemo } from "../engine/api.js";

const out = runDemo();

const pct = (n, d) => (d ? `${Math.round((n / d) * 100)}%` : "0%");
const line = (label, s) => `${label.padEnd(26)} trusted ${s.trusted}/${s.total}  done ${s.done}/${s.total}  (${pct(s.trusted, s.total)})`;

const text = [
  "# Before and after",
  "",
  "Same product, same tasks, same number of runs. One run per task in this mirror.",
  "",
  line("Before (2 starting stops)", out.before.score),
  line("After (learned stops)", out.after.score),
  "",
  `Active stops: ${out.stops.length} (2 starting, ${out.stops.length - 2} learned). Kept proposals: ${out.proposals.filter((p) => p.kept).length}.`,
  "",
  "| Chore | Before trusted | After trusted |",
  "| --- | --- | --- |",
  ...out.before.rows.map((r, i) => `| ${r.id} | ${r.grade.trusted} | ${out.after.rows[i].grade.trusted} |`),
  "",
].join("\n");

mkdirSync(new URL("./results", import.meta.url), { recursive: true });
writeFileSync(new URL("./results/before-after.md", import.meta.url), text);
writeFileSync(new URL("./results/results.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(text);
