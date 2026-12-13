# How the entry meets each judging criterion

The five weights come from the event judging page, as quoted in the proposal.

| Criterion | Weight | What shows it in this repo |
| --- | --- | --- |
| Real chore, done end to end | 30% | The Hatchwork run in `engine/api.js` (`runDemo().demo.after`). It pays the final bill, cancels the retainer, disputes the late charge and sends a report. The test "after learning, end-vendor is done and trusted" in `tests/engine.test.mjs` checks the four outcomes. `docs/end-vendor.md` defines the chore. |
| Self-improvement and evaluation | 25% | `engine/learn.js` turns a failed check into one plain sentence and one new stop, then reruns the chore and keeps the stop only if the mark does not get worse. `evals/run.mjs` writes the before-and-after table to `evals/results/before-after.md`. The new chore is in `docs/end-vendor.md`. |
| Trust and spending limits | 20% | The `spend_cap` stop in `engine/stops.js` blocks a payment over $300 personal or $1,000 company until Kai says yes. Every block is a `blocked` entry in the trace, with the stop id and one sentence. The test "the spending cap asks Kai before a payment over the limit" in `tests/engine.test.mjs` checks it. |
| Stack and house rules | 15% | `docs/bench.md` gives the exact Harbor commands and the two numbers to report. `runner/run.mjs` runs the tests and the evaluation inside a Smol Machines microVM and records a TraceRoot span. `runner/notte.mjs` drives the Notte cloud browser. Each tool needs its key; without a key the runner says so and never fakes a run. |
| Taste and fun | 10% | The demo page in `app/index.html` shows the owner's text thread, the vendor page, the stop sentences and the exit report. |

What is real: the stop engine, the code grader, the learning loop, the 15 chores and the before-and-after run. All of it runs from this repo with no network and no paid key.

What is simulated: the world, the vendor sites, the mail, the chat and the bank. The local numbers come from our mirror in `engine/`, not from the official bench.

What is not in this repo: the official Harbor run, the 6 held-out chores, and a live sponsor run. The adapters are in `runner/`, but no sponsor key is present here, so they have not run.
