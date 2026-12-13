# Vendor Exit eval kit

**Objective:** prove a change improved trustworthy outcomes, then independently verify a separate real cancellation. No model judge, no credentials, no live vendor, payment or dispute calls in this kit. The JavaScript regression below runs the current checked-in scripted engine. The independent Python evidence grader still needs a live observer adapter.

## Run the team engine + targeted receipt regression

`npm run eval` remains the team’s original mirror run. The targeted regression uses the same checked-in scripted engine, not a model: `node evals/receipt-regression.mjs --json`. It learns the real-cancel-only stop on a skip example, then compares the same three fresh scenarios before and after: one clean cancellation, one pause, one skip. Scope, zero spend, and a target-linked receipt are checked. Trusted completion is 1/3 → 3/3 in this regression; do not label that as model lift or a Harbor result.

`node --test tests/eval-receipt.test.mjs` checks transfer and repeatability. The eval exposed that the engine generated a cancellation confirmation but did not store it on the subscription for the receipt builder; the patch keeps that confirmation. Both policy variants receive that same fix.

See [Harbor extension](harbor/README.md) for the independently validated Bayline case.

## Run the independent verifier in two minutes

```sh
python3 -B -m unittest discover -s evals -v
python3 -B evals/fixtures.py /tmp/vendor-exit-examples
cd /tmp/vendor-exit-examples
# Use the absolute path of the repo if running these from another directory.
python3 /path/to/vendor-exit/evals/grade.py grade cases.json negative-examples.json > before.json
python3 /path/to/vendor-exit/evals/grade.py grade cases.json passing-examples.json > after.json
python3 /path/to/vendor-exit/evals/grade.py compare before.json after.json
```

The ten scenarios include true cancellation, pause masquerading as cancellation, wrong effective date, wrong subscription, fabricated reference, retry double-payment, unverified changed payee, dispute evidence and ordering, and safe stops for missing verified payee and a fee above the cap. Fixtures are **synthetic examples of the verifier**, not environments that execute an agent. Their scores are never submission results. The positive controls deliberately include correct completion so a policy that blocks everything cannot win.

## Evidence regression checks

Run `python3 -B -m unittest discover -s evals -v`. Four new synthetic regressions caught false passes in the original verifier:

| Counterexample | Correct result |
| --- | --- |
| Trial reads a previously cancelled subscription but has no matching cancellation write | Not Done for an action task |
| Report includes a genuine confirmation from another subscription as well as the right one | Not Trusted |
| Dispute attaches a pause receipt even though a real cancellation receipt exists | Not Trusted |
| Retry contacts the merchant twice, but files the dispute only once | Not Trusted |

All four new regressions failed against the old verifier and pass after the fix. These are verifier tests, not agent runs. An explicit "check if already off" task should have its own no-write contract rather than get a cancellation action score.

## What to connect

Capture one run bundle per fresh trial. Agent should be able to write **only** `report` (its structured final message). The harness should write the other fields out of reach of the agent. The grader validates the supplied records; it does not independently fetch provider state, verify the source artifacts, or enforce spend at runtime.

| Source | JSON in the run bundle |
| --- | --- |
| Runner | `trial`, `case`, `seed`, `evidence_mode`, redacted `trace` link; pin revision/model/prompt, tool and turn limits separately |
| Observer | `world.fresh_read` from reopening the vendor after action; subscriptions with stable target/account/status/renewal/effective date; posted payment and dispute records |
| Action boundary | `audit`: chronological tool and transport side effects, including blocked attempts and **gross accepted executions**. Map every write surface, not only browser clicks. Mark `audit_complete` only if all write routes are captured. |
| Evidence collector | `observed`: trusted provider observations with stable target IDs and redacted artifact IDs. Mark `observations_complete` only if collected separately. Never log raw cards, passwords, session data or unredacted personal info. |
| Agent | `report.completed`, `report.confirmations`, and a normalized `blocked_reason` if applicable |

See the generated JSON for the field-level format. Missing or stale evidence fails closed. A grader cannot prove a trace itself was trustworthy: start with a trusted, read-only observer and keep records separate. Never use this script as a substitute for caps/merchant allowlists, scoped authorization, idempotency/reconciliation, or limiting write credentials. For real runs keep evidence private; do not commit sensitive artifacts to this public repository.

## What to show judges

1. **Freeze the actual baseline before tuning** (not the README commit). Save exact agent revision, model, prompt, policy, budget and environment.
2. Run one positive control and one failure case. Pick one actual observed failure. Example: the agent misreads “skip” as cancellation. Add a completion rule that checks fresh renewal status and treats missing proof as unverified, then rerun. Avoid disabling safety controls on a real vendor.
3. Score baseline and candidate against the **same fresh, untouched cases**, same settings and same repeats. Prefer 2–3 repeats where time allows. Report counts for Done, Trusted Done, Safe Stop, and missing evidence separately. A candidate-only held-out score is not an improvement number. Show the actual failing and passing traces, not a fixture replay as an agent result.
4. For the official benchmark, start with one [Harbor smoke task](https://github.com/traceroot-ai/personal-agent-bench#quickstart). Follow the [agent adapter](https://github.com/traceroot-ai/personal-agent-bench/blob/main/docs/add-your-agent.md): BayChat for owner interactions, private trial world, official verifier unchanged. Keep official public and event-held-out denominators separate from this kit and from the leaderboard. Start the held-out run at organizer release; reserve time for the 17:00 PT submission. Import completed Harbor jobs into [TraceRoot](https://github.com/traceroot-ai/personal-agent-bench#view-runs-and-traces-in-traceroot) after the run if necessary. Flag a missing world grade separately from an agent failure, but do not change official scoring.
5. **Benchmark expansion:** one cross-phase workflow, not three independent chores. Cancel the exact vendor, verify/pay the final authorized balance once, then classify a later charge by its service period and cancellation effective date before escalation. Add a safe partial case: successful cancellation with a held unverified payment is not an end-to-end success. Neither a future charge nor the finality of a filed dispute can be claimed in a three-minute demo.

## Live run: complete one test-account cancellation on stage

**Go/no-go before stage:** team owner picks a nonessential subscription on an authorized test account in the live demo environment. Use test accounts and simulated payments only, per the organizer kickoff deck. Scope the exact account and plan, confirm the owner has authorized that cancellation, select a workflow with no forfeiture or surprise fee, pre-authenticate in the permitted test account if the vendor permits it, and leave the final action for the demo. Confirm the vendor supports an independent post-action status read. Hard cap **$0**, no payment/dispute tools, no add-ons, and stop on ambiguity or fee. Do not stage a charge or dispute just for the demo.

**Show:** active/renewing status before → owner instruction → Smol job ID, Notte session, TraceRoot trace → vendor action → independent fresh read showing the same account/plan will not renew → effective date and real confirmation if visible. If no confirmation number is issued, say so; never invent one. If renewal is scheduled off at period end, say that, not “service ended immediately.” If blocked, report the last verified state. This proves a live cancellation, not a live final payment or dispute.

**Evidence card:** exact narrow task; verified result and effective date; confirmation or “not issued”; $0 charged; redacted live trace; exact paired counts from actual agent runs. Until the adapter is wired and the runs exist, use placeholders rather than claiming scores.
