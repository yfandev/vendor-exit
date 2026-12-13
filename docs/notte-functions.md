# One Notte Function per vendor

A Notte Function is a Python `run()` that Notte hosts and you call by its ID. Each upload is a new version under the same ID, and every run is recorded.

## Why one function per vendor

Each vendor has its own cancel flow, its own invoice page and its own dispute form. We write that flow once, test it once, and every customer uses it. The library of vendor flows becomes the product. The customer's agent stays thin: it reads the owner's text, calls the right vendor function and checks the result.

## Why it is split into four actions

One call that does the whole exit has no point where a stop can block it. So one function takes an `action`, and the agent calls it step by step:

| Action | What it does | What it refuses |
| --- | --- | --- |
| `quote` | Reads the invoice page and returns the amount and the account on file. | A page with no amount. |
| `pay` | Pays the invoice and returns the confirmation number it saw. | No Kai approval, an approval that does not cover the amount, a submitted or displayed account other than the account on file, a displayed amount that differs from the approved amount, or a missing confirmation. The amount and account checks run before the payment click. |
| `cancel` | Clicks cancel and returns the confirmation number. | A page that does not say "cancelled". A pause or a skipped delivery is not a cancellation. |
| `dispute` | Files the dispute and returns the case number. | No cancellation proof, or a page with no case number. |

The agent calls `quote`, runs the stop check, then calls `pay` with an approval token that covers the amount. The token is `kai:<amount>`, and the function checks it again. So a direct call from another service cannot pay without the approval.

## Files

- `functions/hatchwork.py`: the function. Importing it opens no browser, so the guards are testable with no key.
- `runner/notte-function.mjs`: the caller for the bench. It sends the key in both headers, as Notte requires, and preserves a function refusal even when the run status is `closed`.
- `worker/stack.mjs`: the caller the product uses. It pays in the browser, then runs the agent inside one Smol machine.
- `tests/test_guards.py`: Guard tests for the invoice, cancellation and dispute flows.
- `tests/notte-function.test.mjs`: Bench caller tests, with a stubbed fetch.
- `tests/stack.test.mjs`: Tests for the product caller and its Notte event stream.
- `worker/notte-evidence.mjs`: Reads live Hatchwork observations and looks up recorded MP4s by saved session ID.

## Deploy

Write the function with a `run()` entry point and upload it with the Notte SDK:

```python
from notte_sdk import NotteClient
client = NotteClient()
fn = client.Function(path="functions/hatchwork.py", name="Hatchwork exit", shared=False)
print(fn.function_id)
```

`VENDOR_BASE_URL` is `https://ve.freebuff.site/hatchwork`, the portal this site serves for this vendor. Each vendor gets its own path. The deployed function is `d4aecf1c-af2c-44b7-84bd-55841d4f4fd1`.

The Worker reads Notte's function event stream to learn when each browser session
starts. The authenticated dashboard requests read-only JPEG frames while the
session is active. The run saves the session ID, and replay uses a fresh Notte
MP4 URL when the owner opens a recording. The URL may take time to become
available after the browser closes.

A call returns its result after the run closes. A quote against the live portal takes about 3 seconds. A pay click returns the confirmation number the page showed, for example `{"ok": true, "confirmation": "BL-A9EEQJ"}`. Without an approval it returns `{"ok": false, "refused": "No approval. Kai must say yes before this payment."}` and opens no browser.

## The limit

A function runs in Notte's cloud. personal-agent-bench runs inside Harbor, with local fake sites that the cloud cannot reach. So a function cannot complete a bench chore. The bench score still comes from our agent inside Harbor. This layer is the product path for real vendors.
