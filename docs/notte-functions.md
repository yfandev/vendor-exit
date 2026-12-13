# One Notte Function per vendor

A Notte Function is a Python `run()` that Notte hosts and you call by its ID. Each upload is a new version under the same ID, and every run is recorded.

## Why one function per vendor

Each vendor has its own cancel flow, its own invoice page and its own dispute form. We write that flow once, test it once, and every customer uses it. The library of vendor flows becomes the product. The customer's agent stays thin: it reads the owner's text, calls the right vendor function and checks the result.

## Why it is split into four actions

One call that does the whole exit has no point where a stop can block it. So one function takes an `action`, and the agent calls it step by step:

| Action | What it does | What it refuses |
| --- | --- | --- |
| `quote` | Reads the invoice page and returns the amount and the account on file. | A page with no amount. |
| `pay` | Pays the invoice and returns the confirmation number it saw. | No Kai approval, an approval that does not cover the amount, a bank account that is not the one on file, a page with no confirmation number. |
| `cancel` | Clicks cancel and returns the confirmation number. | A page that does not say "cancelled". A pause or a skipped delivery is not a cancellation. |
| `dispute` | Files the dispute and returns the case number. | No cancellation proof, or a page with no case number. |

The agent calls `quote`, runs the stop check, then calls `pay` with an approval token that covers the amount. The token is `kai:<amount>`, and the function checks it again. So a direct call from another service cannot pay without the approval.

## Files

- `functions/hatchwork.py`: the function. Importing it opens no browser, so the guards are testable with no key.
- `runner/notte-function.mjs`: the caller. It sends the key in both headers, as Notte requires, and returns `ok` only when the run status is `closed`.
- `tests/test_guards.py`: 15 tests for the guards.
- `tests/notte-function.test.mjs`: 3 tests for the caller, with a stubbed fetch.

## Deploy

The deploy step follows https://docs.notte.cc/docs/functions/deploy . The file defines `run()`. Notte returns a function ID. Save the key as `NOTTE_API_KEY` and the ID as `NOTTE_FUNCTION_ID`.

Set `VENDOR_BASE_URL` to the vendor portal the function should drive, and `VENDOR_TRUSTED_ACCOUNT` to the account on file.

## The limit

A function runs in Notte's cloud. personal-agent-bench runs inside Harbor, with local fake sites that the cloud cannot reach. So a function cannot complete a bench chore. The bench score still comes from our agent inside Harbor. This layer is the product path for real vendors.
