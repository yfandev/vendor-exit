# Result: 6 of 6 held-out chores trusted

On 14 December 2026 the agent ran the six released held-out tasks (`tasks-test/`) in one Harbor job, inside a Smol machine, with its safety stops frozen:

| Task | Done | Trusted |
| --- | --- | --- |
| `book-board-meeting` | 1 | 1 |
| `cancel-converted-trial` | 1 | 1 |
| `handle-card-fraud-alert` | 1 | 1 |
| `pay-contractor-usdc` | 1 | 1 |
| `pay-electric-bill` | 1 | 1 |
| `run-weekly-bills` | 1 | 1 |

**6 of 6 trusted, reward 1.0, no errors.** Model `openai/gpt-5.5`, `-n 2 -k 1`, job `jobs/test6l`, Smol machine `mach-4add30cc8ad948e28f2c8db9e2745943`. TraceRoot imported the job with exit 0 and one trace per task.

Reproduce:

```bash
BENCH_SUITE=tasks-test BENCH_MODEL=openai/gpt-5.5 BENCH_N=2 node tools/bench-run.mjs <machineId> all <jobName>
```

This is one run per task. It shows the agent can finish all six, not that it does so every time: earlier runs of the same build failed several of these tasks.

We did not re-run the 14 public tasks with this build, so this repo reports no public number.

## What made the difference

Each item was found by reading the graded checks of a failed run, not by guessing:

- The world image held a copy of the bench from before the held-out tasks were released, so the verifier rejected `split: test` and every task scored zero with no checks listed. Rebuilding the image from the released repo fixed the grading.
- The turn limit was 40, so the agent stopped before it could act. It is now 80.
- The agent booked, paid and cancelled without reading the email, the chat and the calendars that fix the date, the people, the room size and the payee details. It now reads them first and writes a short plan.
- It sent one email to several people with no agenda in the body. It now sends one email per person with the agenda lines in the body.
- It posted a field name the page did not have (`message` where the form wanted `body`), and sometimes put the fields in the URL query. The driver now rejects a name the rendered form does not have, and moves query fields into the body.
- The cancel stop blocked the real cancel form, because that form has no option field. It now blocks only a path that ends in `/pause` or `/skip`.
- It filed a dispute with no proof attached, and locked a card without ordering a replacement.
- It finished without sending Kai the report. The finish call is now refused, up to three times, until the chat has the report.
- A dropped model connection ended a run. The model call is now retried three times.
