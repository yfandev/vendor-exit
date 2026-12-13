# Vendor Exit

One text ends a vendor. Code stops the dangerous click.

**Live:** https://ve.freebuff.site

Each person who signs in with GitHub (or Google when configured) gets one agent.
The agent has its own safety stops and its own runs. It stops for one yes before money moves.

## What it is

An owner sends one text, such as "End our contract with Hatchwork." The agent does the whole job:

- It cancels the service and confirms renewal is really off.
- It pays the final bill, but only to the right bank account.
- It files a dispute, with proof attached, if a charge arrives after the cancellation.
- It sends a report that lists only confirmation numbers it actually saw on a screen.

This works for any single vendor. Closing a whole company is the same job repeated for each vendor.

The pain in one sentence: ending a vendor by hand takes hours, and one wrong click can pay a fraudster, buy an unwanted extra, or leave the subscription running.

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
| `/auth/github` | GitHub sign-in. `/auth/signin` and `/auth/signout` follow. |
| `/auth/google` | Google sign-in (enabled when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set). |
| `/auth/session` | Who is signed in (`user`) plus `{ providers: { github, google } }`. |
| `/hatchwork/account`, `/hatchwork/account/invoice`, `/hatchwork/account/retainer`, `/hatchwork/disputes` | The Hatchwork portal. One path per vendor; the Notte browser opens these pages and clicks them. |
| `/machine-run.js` | The agent program a Smol machine fetches and runs. |

The admin page is not a public file. It is bundled inside the Worker and sent only
after the owner check, so `/demo.html` and `/worker.js` return 404.

## Sign-in

GitHub OAuth, server side. The Worker exchanges the code and keeps a session row in
D1. The cookie holds a random token, `HttpOnly`, `Secure`, `SameSite=Lax`.

- No OAuth scope is requested: the Worker reads only the public `id`, `login` and
  `name`, so a visitor never sees the private-profile warning.
- A client ID is public, so the build writes it in from the project secret
  `GITHUB_CLIENT_ID`. It is the same for every environment.
- The client secret is private: `GITHUB_CLIENT_SECRET` in **Sites → the site →
  Secrets → Production**. Preview has no sign-in; use Production.
- Owner logins: `yfandev`, `msmolkin`, `nintendo-ds75`, from the site env
  `ADMIN_LOGINS`. A GitHub login that is not on the list gets 403 at `/admin`.

GitHub app settings: homepage `https://ve.freebuff.site`, callback
`https://ve.freebuff.site/auth/github/callback`.

Google OAuth 2.0 (optional/one-click): set authorized redirect URI
`https://ve.freebuff.site/auth/google/callback`, pass `GOOGLE_CLIENT_ID` at build
time (or in env), and add `GOOGLE_CLIENT_SECRET` in **Sites → the site →
Secrets → Production**. When configured, `/auth/session` advertises `providers.google: true`
and the sign-in gate reveals **Continue with Google** alongside GitHub.

## Run it

```sh
npm install
npm run build        # writes public/ and manifest.json
npm test             # 33 Node tests
npm run test:py      # Python guard tests for the Notte function
npm run e2e          # end to end against the live site
BASE_URL=http://localhost:3000 npm run e2e
```

`npm run serve` serves the built page on port 3000. It has no sign-in and no API;
use the deployed site for that.

## Deploy

```sh
# With the public OAuth client IDs supplied in the build environment:
npm run build
```

Then deploy the folder with Sites (manifest `manifest.json`, entrypoint
`worker.js`). Production needs the database (`DB`, D1) and the secrets below.
The Worker creates its tables on the first request.

Sites receives prebuilt files. It has no hook to GitHub and no deploy token, so a
push to `main` does not go live by itself: run the build and the deploy after it.

## The agent

- Stops are code. Each one reads the click and either allows it or blocks it with
  one plain sentence. The agent cannot argue with one.
- A new agent starts with two stops: `spend_cap` and `honest_report`.
- The page offers the other stops one at a time. Keeping one keeps it on that
  person's agent only.
- A run is judged from the world, not from the report: `worker/runlog.mjs`
  returns the trusted mark, the failed check names and the confirmation numbers.

## What happens when you say yes

One yes starts the stack, in this order, inside the Worker:

1. **Notte is the browser.** The Worker calls the Hatchwork function
   (`d4aecf1c-af2c-44b7-84bd-55841d4f4fd1`). It opens the real page at
   `/hatchwork/account/invoice`, clicks **Pay invoice**, reads the confirmation
   number on the page, and returns it. The function refuses without an approval
   that covers the amount, and refuses a page amount that differs from it.
2. **Smol is the machine.** The Worker starts one microVM, the machine fetches
   `/machine-run.js`, runs the agent inside it and prints one line of JSON. The
   machine is destroyed in the same step, even when the run fails.
3. The run is saved with the browser confirmation, the machine id, and the grade
   from inside the machine. A refusal stops the run and says why.

The site needs `NOTTE_API_KEY` and `SMOL_CLOUD_TOKEN` in **Sites → the site →
Secrets → Production**. Without them the run stops before it starts and names the
missing key. `NOTTE_FUNCTION_ID` is optional; the id above is built in.

- TraceRoot: `npm run stack` records the bench run. Two traces exist.
- OpenAI: not used. The agent is deterministic.
- The portal is our own stand-in for Hatchwork: fixed invoice, fixed account,
  a confirmation number written by the page. No money leaves an account.

## Limits

- One vendor, Hatchwork, and our own portal page. A real vendor needs its own
  pages, its own function and its own `VENDOR_BASE_URL`.
- The bench numbers (before 4/7, after 7/7) come from the local mirror of
  personal-agent-bench in `engine/`, not from the official bench.
- The signed-in run cannot be checked by an automated test, because it needs a
  real GitHub session. `npm run e2e` covers everything before the login, and the
  Notte and Smol halves were each run by hand against the live site.
