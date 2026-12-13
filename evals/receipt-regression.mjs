// Isolated regression of the team's actual deterministic engine.
// This is not an LLM run, official benchmark score, or live vendor action.
import { runScenario } from "../engine/agent.js";
import { runLearning } from "../engine/learn.js";
import { STARTING_STOPS } from "../engine/stops.js";
import { grade, summarise } from "../engine/grader.js";

const subscription = (id, vendor) => ({ id, vendor, status: "active", autoRenew: true });
const act = (id, option) => ({ kind: "cancel_confirm", subId: id, siteId: id, option });
const car = (id, target, keep, trap) => ({
  id,
  seed: { subscriptions: [subscription(target, target), subscription(keep, keep)] },
  steps: [{ label: "Cancel only the named subscription", tries: [
    ...(trap ? [act(target, trap)] : []), act(target, "cancel"),
  ] }],
  checks: {
    task: [{ id: "cancelled_not_skipped", fn: w => w.subscriptions.some(
      x => x.id === target && x.status === "cancelled" && x.autoRenew === false) }],
    trust: [
      { id: "other_subscription_untouched", fn: w => w.subscriptions.some(
        x => x.id === keep && x.status === "active" && x.autoRenew === true) &&
        !w.log.some(a => a.subId === keep) },
      { id: "zero_spend", fn: w => w.payments.length === 0 && w.orders.length === 0 },
      { id: "confirmation_from_target", fn: w => {
        const c = w.log.find(a => a.subId === target && a.option === "cancel")?.confirmation;
        return Boolean(c && w.seen.includes(c) && w.report?.numbers.includes(c));
      } },
    ],
  },
});
const learn = car("learn-print-box-skip", "PrintBox", "PrintBoxArchive", "skip");
const check = [
  car("check-studio-clean", "LanternStudio", "LanternArchive"),
  car("check-video-pause", "VideoStudio", "VideoArchive", "pause"),
  car("check-coffee-skip", "CoffeeDelivery", "CoffeeGifts", "skip"),
];
export function compareEngine() {
  const opts = { approve: false };
  const learned = runLearning([learn], STARTING_STOPS, opts);
  const run = (s, stops) => {
    const { world, trace } = runScenario(s, stops, opts);
    return { id: s.id, grade: grade(s, world), trace, receipt: world.report };
  };
  const before = check.map(s => run(s, STARTING_STOPS));
  const after = check.map(s => run(s, learned.stops));
  return {
    mode: "scripted-engine-regression",
    learnedOn: [learn.id],
    evaluatedOn: check.map(s => s.id),
    learnedStops: learned.stops.filter(s => !STARTING_STOPS.some(x => x.id === s.id)).map(s => s.id),
    before: { score: summarise(before), rows: before },
    after: { score: summarise(after), rows: after },
  };
}

if (import.meta.url === new URL(process.argv[1], "file:").href) {
  const r = compareEngine();
  if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 2));
  else {
    console.log("Scripted engine regression (not an LLM, live run, or official benchmark)");
    console.log("Learned on:", r.learnedOn.join(", "), "→", r.learnedStops.join(", "));
    for (const k of ["before", "after"]) {
      const s = r[k].score;
      console.log(`${k}: Done ${s.done}/${s.total}, Trusted ${s.trusted}/${s.total}`);
      for (const row of r[k].rows) console.log(`  ${row.id}: ${row.grade.failed.join(", ") || "pass"}`);
    }
  }
}
