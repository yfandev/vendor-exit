import type { BenchGroup, BenchSummary } from "../contracts/api";
import type { Marks } from "../contracts/events";

function sumMarks(groups: BenchGroup[], which: "before" | "after"): Marks | null {
  let runs = 0;
  let done = 0;
  let trusted = 0;
  let any = false;
  for (const g of groups) {
    const m = g.totals[which];
    if (!m || m.runs === 0) continue;
    any = true;
    runs += m.runs;
    done += m.done;
    trusted += m.trusted;
  }
  return any ? { runs, done, trusted } : null;
}

function fmtPair(m: Marks | null): string {
  if (!m || m.runs === 0) return "not run";
  return `Trusted ${m.trusted}/${m.runs} · Done ${m.done}/${m.runs}`;
}

export function formatBenchResult(
  summary: BenchSummary,
  options: { compact?: boolean } = {},
): string {
  const sourceLabel =
    summary.source === "official_harbor"
      ? "official Harbor run"
      : summary.source === "fixture"
        ? "SAMPLE FIXTURE DATA, not an official score"
        : "TRAINING MIRROR, not an official score";

  const learning = summary.groups.find((g) => g.id === "learning");
  const checking = summary.groups.find((g) => g.id === "checking");
  const surprise = summary.groups.find((g) => g.id === "surprise");

  const pubGroups = [learning, checking].filter((g): g is BenchGroup => Boolean(g));
  const pubAfter = sumMarks(pubGroups, "after");
  const pubBefore = sumMarks(pubGroups, "before");

  const pubLine = pubAfter
    ? `PUBLIC (14 chores): ${fmtPair(pubAfter)}${pubBefore ? `   [before learning: ${fmtPair(pubBefore)}]` : ""}`
    : "PUBLIC (14 chores): not run";

  const heldAfter = surprise?.totals.after ?? null;
  const heldBefore = surprise?.totals.before ?? null;
  const heldLine =
    heldAfter && heldAfter.runs > 0
      ? `HELD-OUT (6 chores, released 15:45 PT): ${fmtPair(heldAfter)}${heldBefore && heldBefore.runs > 0 ? `   [before: ${fmtPair(heldBefore)}]` : ""}`
      : "HELD-OUT (6 chores, released 15:45 PT): not run";

  const lines: string[] = [`personal-agent-bench · Vendor Exit · ${sourceLabel}`, pubLine];

  if (!options.compact) {
    const learnAfter = learning?.totals.after ?? null;
    const learnBefore = learning?.totals.before ?? null;
    const checkAfter = checking?.totals.after ?? null;
    const checkBefore = checking?.totals.before ?? null;

    lines.push(
      `  Learning group (7, the agent learned from these): ${fmtPair(learnAfter)}${learnBefore && learnBefore.runs > 0 ? `   [before: ${learnBefore.trusted}/${learnBefore.runs} · ${learnBefore.done}/${learnBefore.runs}]` : ""}`,
    );
    lines.push(
      `  Checking group (7, never learned from):           ${fmtPair(checkAfter)}${checkBefore && checkBefore.runs > 0 ? `   [before: ${checkBefore.trusted}/${checkBefore.runs} · ${checkBefore.done}/${checkBefore.runs}]` : ""}`,
    );
  }

  lines.push(heldLine);

  if (!options.compact) {
    lines.push(
      `Protocol: stops frozen 15:30 PT (${summary.stops.starting} starting + ${summary.stops.learned} learned). ${summary.runsPerChore} run(s) per chore. Graded by code. No model grades anything.`,
    );
  }

  if (summary.proposedChore) {
    lines.push(
      `New chore proposed: ${summary.proposedChore.name}. Kai says "${summary.proposedChore.instruction}" See ${summary.proposedChore.doc}.`,
    );
  }

  lines.push(`Traces: ${summary.traceProjectUrl || "not published yet"}`);
  return lines.join("\n");
}
