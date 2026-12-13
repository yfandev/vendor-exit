# Vendor Exit

One text ends a vendor. Code stops the dangerous click.

**Live:** https://ve.freebuff.site

Each person who signs in with GitHub gets one agent. The agent has its own safety
stops and its own runs. It stops for one yes before money moves.

## What is here

| Path | What it is |
| --- | --- |
| `/` | The agent page. Sign-in gate for visitors, then the agent. |
| `/agent` | The same page. |
| `/admin` | The monitoring page from the bench. Owner only, checked by the server. |
| `/api/agent` | The signed-in agent, its stops, and its runs. |
| `/api/exit` | Start an exit. It stops at the payment and waits for a yes. |
| `/api/runs/:id/decision` | Yes or no on the payment. |
| `/api/stops` | Keep one more stop on this agent. |
| `/auth/github` | GitHub sign-in. `/auth/signout` follows, and `/auth/session` says who is signed in. |

The admin page is not a public file. It is bundled inside the Worker and sent only
after the owner check, so `/demo.html` returns 404.

## Sign-in

GitHub OAuth, server side. The Worker exchanges the code and keeps a session row in
D1. The cookie holds a random token, `HttpOnly`, `Secure`, `SameSite=Lax`.

- A client ID is public, so the build writes it in from the project secret
  `GITHUB_CLIENT_ID`. It is the same for every environment.
- The client secret is private: `GITHUB_CLIENT_SECRET` in **Sites → the site →
  Secrets → Production**. Preview has no sign-in; use Production.
- Owner login: `yfandev`. Change it with the site variable `ADMIN_LOGINS`
  (comma list of GitHub logins).

GitHub app settings: homepage `https://ve.freebuff.site`, callback
`https://ve.freebuff.site/auth/github/callback`.

## Run it

```sh
npm install
npm run build        # writes public/ and manifest.json
npm test             # Node tests
npm run test:py      # Python guard tests for the Notte function
npm run e2e          # end to end against the live site
BASE_URL=http://localhost:3000 npm run e2e
```

`npm run serve` serves the built page on port 3000. It has no sign-in and no API;
use the deployed site for that.

## Deploy

```sh
npm run build
```

Then deploy the folder with Sites (manifest `manifest.json`, entrypoint
`worker.js`). Production needs the database (`DB`, D1) and the secret above.
The Worker creates its tables on the first request.

## The agent

- Stops are code. Each one reads the click and either allows it or blocks it with
  one plain sentence. The agent cannot argue with one.
- A new agent starts with two stops: `spend_cap` and `honest_report`.
- The page offers the other stops one at a time. Keeping one keeps it on that
  person's agent only.
- A run is judged from the world, not from the report: `worker/runlog.mjs`
  returns the trusted mark, the failed check names and the confirmation numbers.

## Sponsor stack

- Notte: one Python function per vendor, in `functions/hatchwork.py`. Deployed as
  function `e91dfe39-167c-4b61-9729-c43be3cb2d02`.
- Smol Machines: `npm run stack` runs the tests and the eval inside a sealed
  machine, then destroys it.
- TraceRoot: `npm run stack` records the run. Two traces exist.
- OpenAI: not used. The agent is deterministic.

## Limits

- One vendor, Hatchwork, and a simulated portal. A real vendor needs its own
  function and a real site.
- The bench numbers (before 4/7, after 7/7) come from the local mirror of
  personal-agent-bench in `engine/`, not from the official bench.
- The signed-in run cannot be checked by an automated test, because it needs a
  real GitHub session. `npm run e2e` covers everything before the login.
