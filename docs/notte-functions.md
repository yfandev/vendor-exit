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

The agent calls `quote`, runs the stop check, then calls `pay` with an approval token that covers the amount. The token is `kai:<amount>`, and the function checks it again. So a direct call from another service cannot pay without the approval. The cheap refusals run before a browser opens, so a refused call costs no session.

## Files

- `functions/hatchwork.py`: the function. Importing it opens no browser, so the guards are testable with no key.
- `runner/notte-function.mjs`: the caller. It sends the key in both headers, as Notte requires, and returns `ok` only when the run status is `closed`.
- `tests/test_guards.py`: 16 tests for the guards.
- `tests/notte-function.test.mjs`: 3 tests for the caller, with a stubbed fetch.

## Deploy

The deploy step follows https://docs.notte.cc/docs/functions/deploy . The file defines `run()`. Notte returns a function ID.

```python
from notte_sdk import NotteClient

client = NotteClient()
fn = client.Function(path="functions/hatchwork.py", name="vendor-exit-hatchwork", shared=False)
print(fn.function_id)
```

To change a deployed function, call `fn.update(path="functions/hatchwork.py")`. To call it, use `fn.run(action="quote")`.

The file reads no environment variables, so Notte needs no function secrets. A real vendor sets `VENDOR_BASE_URL` and `TRUSTED_ACCOUNT` in the file, one function per vendor.

## Status

Deployed on 13 December 2026 as function `e91dfe39-167c-4b61-9729-c43be3cb2d02`.

Two calls returned status `closed`:

- `pay` with no approval: refused before a browser opened.
- `quote` against example.com: opened the page, read it, and refused because the page has no invoice amount.

The first real vendor portal is not built. Until it is, the function can be run and refused, but it cannot complete a payment.

## The limit

A function runs in Notte's cloud. personal-agent-bench runs inside Harbor, with local fake sites that the cloud cannot reach. So a function cannot complete a bench chore. The bench score still comes from our agent inside Harbor. This layer is the product path for real vendors.
