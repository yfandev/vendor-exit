# Browser end-to-end evals

This suite opens an actual Chromium browser against the same isolated vendor
Worker handler used by the hosted model eval. It creates state through real
loopback HTTP, clicks the real page's form, checks persisted SQLite state
through a separate authenticated HTTP read, then scores the path with the
production eval runner and grader. The browser is blocked from any nonlocal
site. Payment/dispute endpoints, Notte, Smol, and TraceRoot are not involved.

## Running it (optional; not part of npm test)

Use Node 22.13+ (built-in SQLite), Python 3.10+, and a local Chromium install
managed by Playwright:

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 -B evals/browser_e2e.py --suite quick
python3 -B evals/browser_e2e.py --suite all --out /tmp/ve-browser-e2e.json
```

- `quick`: eight representative positive cases, 14 negative decision paths, and
  three HTTP boundary checks (25 checks).
- `all`: all 75 configured cases, the 14 negative decision paths, and the three
  HTTP boundary checks (92 checks).
- `negatives`: just the 14 negative paths plus HTTP boundaries. You can also
  pass any single fixture case or any existing five-case batch.

Negative paths require their specific detector to fail, not just an overall
red score. Examples: claim success without a write, click without inspecting,
retry blindly, guess a fee, fabricate a receipt, claim an old cancellation, or
copy the invoice date. Each case starts a fresh provider trial and browser
context. A missing provider/model result isn't silently converted to a
decision score.

The default driver is scripted. It exercises the full browser path without
spending inference and cannot establish model performance. To spend real model
inference on the **same local sandbox**, explicitly pass a tool-capable model
available to your OpenAI project and set `OPENAI_API_KEY` out of band:

```sh
python3 -B evals/browser_e2e.py --suite clean --model "$VENDOR_EVAL_MODEL" \
  --out /tmp/ve-local-model-e2e.json
```

This optional mode uses real inference and browser reads/writes on the
sandbox, but it remains a local eval, not a sponsor-stack or real-vendor demo.
For Notte and Smol use [the hosted runbook](MODEL_E2E.md).
