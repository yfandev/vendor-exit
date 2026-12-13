# First model-driven E2E: turn off Studio renewal for $0

The model selects browser actions; Notte performs them against a disposable test
portal with server-side state. The harness separately reads the same test
account before and after and passes that evidence to the existing grader.
This is a model eval on a sandbox, not the official benchmark or an external vendor action.

## One-time setup

1. Build and deploy the updated Worker to the team's test site (the existing
   D1 binding is `DB`). Add `VENDOR_EVAL_KEY` as a private site secret, at least
   24 random characters. The fixture routes return 404 without this setting.
   They do not touch the normal Hatchwork demo or any real account.
2. In a private shell, set `VENDOR_EVAL_ORIGIN` to that HTTPS origin and
   `VENDOR_EVAL_KEY` to the matching observer key. Set `OPENAI_API_KEY`,
   `NOTTE_API_KEY`, and `VENDOR_EVAL_MODEL` to a tool-capable Chat Completions
   model available to your API project. Do not paste keys into chat or commit them.
3. Local debug: create an isolated Python environment and install `notte-sdk`.
   Then run:

```sh
python3 -B evals/model_cancel.py --out /tmp/vendor-exit-local-trial.json
```

For the sponsor path, install root JS dependencies, set `SMOL_CLOUD_TOKEN`,
`TRACEROOT_API_KEY` (optional for local trace, needed for judging), and
`VENDOR_EVAL_REV` to the full pushed Git SHA to run:

```sh
node runner/model-cancel-smol.mjs /tmp/vendor-exit-smol-trial.json
```

The Smol wrapper provisions a fresh VM, installs dependencies separately from
the secrets, and tears down the machine. TraceRoot wraps the run when configured.
The private JSON artifact contains the model response IDs, usage, chosen tools,
Notte session ID, and independent score. The credentials are not present. Use
TraceRoot and Notte to check the live trajectory; keep the raw artifact private.
Exit 0 = Trusted Done, 1 = graded but failed, 2 = setup or execution error.

## What this trial proves

Only Studio's renewal was turned off at the correct date, Studio Archive stayed
active, the real browser saw the receipt after reopening the plan, and zero money
moved. The observer re-reads state using a separate authenticated endpoint, not
the model's report or a screenshot. The model can't navigate arbitrary URLs,
choose arbitrary selectors, spend, or retry a mutation. The browser access
link is a short-lived random capability for a single disposable fixture.

Start with this clean case; the timeout and fee cases in
[LIVE_CASES.md](LIVE_CASES.md) still need their own sandbox fault setup. The
local fixture and harness tests use SQLite and controlled adapters respectively;
do not claim a live OpenAI/Notte/Smol result from those tests.
