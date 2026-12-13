# Running an official bench task with our agent

The public bench and the six surprise tasks are Harbor tasks. Harbor needs an
agent to run inside each trial. `vendor_exit/` is that agent, and it is the only
part of this repo that puts our safety stops on a real bench task's write path.

## What is here

| File | What it does |
| --- | --- |
| `vendor_exit/gate.py` | The safety stops, in Python. Same ids and same sentences as `engine/stops.js`. |
| `vendor_exit/driver.py` | The agent that runs in the trial container. It gives the model three tools, and every write goes through the gate. |
| `vendor_exit/agent.py` | The adapter Harbor loads with `-a vendor_exit.agent:VendorExitAgent`. |
| `vendor_exit/tests/` | The Python tests: the stops, the driver, and the adapter against a fake container. |

## How the stops act in a trial

The driver has one write tool, `http_request`. Before a `POST`, `PUT`, `PATCH`
or `DELETE` leaves the container, `gate.normalize()` turns it into an action
(pay, cancel, dispute, checkout, report) and `gate.gate()` reads it.

1. **Allowed:** the request is sent.
2. **Blocked:** the request is not sent. The model gets one sentence back, such
   as "$2,450.00 is over Kai's $300.00 limit. This needs Kai to say yes in the
   chat first." The model must then ask Kai in BayChat, read the reply, and send
   the same request with Kai's exact words in `approval_from`. The driver accepts
   that quote only if the words really appeared on a page it read in this run.

The driver also keeps the set of confirmation numbers that appeared on a page it
read, and `honest_report` refuses a report with a number that is not in that set.

## Run one public task, then the set

On a machine with Docker and `uv`:

```sh
git clone https://github.com/traceroot-ai/personal-agent-bench
cd personal-agent-bench
make image
export PYTHONPATH=/path/to/vendor-exit
export OPENAI_API_KEY=<your key>

# one smoke task
harbor run -p tasks -i pay-rent -a vendor_exit.agent:VendorExitAgent \
           -m openai/gpt-4.1-mini -y -n 1 -k 1 -o jobs --job-name smoke
cat jobs/smoke/pay-rent__*/verifier/grade.json

# all 14 public tasks
harbor run -p tasks -a vendor_exit.agent:VendorExitAgent -m openai/gpt-4.1-mini -y -n 1 -k 2

# the surprise set, when the organizers release it into tasks/
harbor run -p tasks -a vendor_exit.agent:VendorExitAgent -m openai/gpt-4.1-mini -y -n 1 -k 2
```

`-a` needs our repo on `PYTHONPATH`. Our package is `vendor_exit`, not `harbor`,
so it never shadows Harbor itself.

The driver reads `VENDOR_EXIT_MODEL`, `VENDOR_EXIT_API_KEY` and
`VENDOR_EXIT_BASE_URL`. The adapter builds them from Harbor's `-m` value and the
`OPENAI_API_KEY` (or `ANTHROPIC_API_KEY`) in the environment. A key that is
missing fails the trial with a clear message; it never reports a run that did
not happen.

## Traces

With `TRACEROOT_API_KEY` set and `traceroot-harbor` installed, add
`--plugin traceroot` to the run, or import afterwards:

```sh
traceroot-harbor import jobs/smoke
```

Our own trace is written to `<trial logs>/agent/vendor-exit.json`. It lists every
blocked write with its stop id, every confirmation number the run really saw,
and every page it opened.

## What is checked here, and what is not

Checked in this repo, with no Docker and no key:

- The Python tests pass, including the adapter loaded through Harbor's own
  `import_class` with `base=BaseAgent`. `VendorExitAgent` is concrete, so
  `-a vendor_exit.agent:VendorExitAgent` resolves.
- A blocked write is never sent: the driver tests assert the network call does
  not happen.
- A quote that did not appear in the run does not unlock a payment.
- `vendor_exit/gate.py` and `engine/stops.js` hold the same stop ids; a test
  reads the JavaScript and fails if they drift.

Not checked here:

- No Harbor task has been run. The build machine has no Docker, so
  `harbor run` stops at "Docker is not installed or not on PATH".
- No bench score exists for this agent. Until one run writes a `grade.json`,
  report no number.
- The gate's balance and payee facts come from what the run reads, not from a
  trusted observer. A payment over the cap is always caught, because the cap
  needs only the amount. The company floor is checked only when the run has read
  a balance.

## For the surprise set

The six tasks arrive at 15:45. They are graded by the same Harbor verifier, so
no code changes are needed for a new task. Only the model's reading of a new
site is new work.

1. Prove the adapter on one public task first (`pay-rent`).
2. At 15:45, put the six task folders in `tasks/` and run the same command with
   the same `-k`.
3. Report the public score and the held-out score as two numbers, and say how
   many repeats each used.
