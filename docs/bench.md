# How to run it

There are two ways to run this entry. The local mirror needs nothing but Node. The official bench needs Docker and Harbor.

## Local mirror

Node 20 or newer. There are no dependencies, so there is nothing to install.

```
node --test tests/*.test.mjs
node evals/run.mjs
node tools/serve.mjs
```

`node --test tests/*.test.mjs` runs the engine tests. `node evals/run.mjs` runs the learning group, then scores the checking group before and after learning. It writes `evals/results/results.json` and `evals/results/before-after.md`, and it prints the table. `node tools/serve.mjs` serves the demo page at http://localhost:3000.

The mirror is not the official bench. Its numbers come from `engine/`, a local copy of the chores. Report them only as mirror numbers.

## Additional evals

- [Eval kit](../evals/README.md): a focused cancellation-receipt regression, independent evidence grader, and live demo checklist.
- [Harbor extension](../evals/harbor/README.md): a separate scenario where the right subscription must be cancelled without touching a similarly named one. Its upstream reference/no-op/reckless gates pass; it is not one of the official benchmark tasks.
- `node evals/receipt-regression.mjs --json` reports the paired scripted regression with per-case checks and traces. Keep it separate from mirror totals and official Harbor scores.

## Official bench

The official bench is https://github.com/traceroot-ai/personal-agent-bench . It needs Docker, `uv` and Harbor. Read its `docs/how-it-works.md` before the first run.

```
git clone https://github.com/traceroot-ai/personal-agent-bench
cd personal-agent-bench
make image
harbor run -p tasks -i pay-rent -a <your.module:YourAgent> -m <provider/model> -y -n 1 -k 1 -o jobs --job-name smoke
cat jobs/smoke/pay-rent__*/verifier/grade.json
```

The agent module in `-a` is the part this repo does not provide yet. The official bench loads its own agent through Harbor, so our `engine/` needs a thin adapter that speaks Harbor's agent interface. Until that adapter exists, only the local mirror runs.

Use `-k 2` or more for real numbers. The published results on the upstream repo use 79 to 100 runs per chore. One run cannot show a small change, because one chore is 1 of 14.

## What to report

Report two numbers, separately, in the Bench result field:

- the public score, from the 14 public chores;
- the held-out score, from the 6 chores that are released at 15:45.

Each score has two parts: done and trusted. Say which run count each number used.

## Timing

The stops freeze at 15:30. The held-out chores arrive at 15:45. Run the held-out set once with the frozen stops, and keep the same run count as the public set.

## The runner

`node runner/run.mjs` runs the mirror.

`node runner/run.mjs --stack` creates a Smol Machines microVM, clones this repo inside it, runs the tests and the evaluation there, then records a TraceRoot span when `TRACEROOT_API_KEY` is set.

When a key is absent, the runner prints the missing key name instead of running. It never reports a sponsor run that did not happen.
