# Worklog — Vendor Exit

## Goal

Build a hackathon-winning, end-to-end **Vendor Exit** personal agent and UI for the Personal Agents Hackathon (San Francisco, Dec 13, 2026 — co-hosted by Notte, Smol Machines, and TraceRoot on BuilderBase), grounded in deterministic code safety stops and verified `personal-agent-bench` improvements.

## Actions & Findings (2026-12-13)

1. **Connected collaborator access & synced repository:**
   - Synced repo through `8779115`: `engine/` (15-chore local mirror, 2 starting stops + 8 learnable stops, deterministic grader, learning loop), `app/` (v0 static browser prototype deployed via `manifest.json` -> `public/` at `https://vendor-exit-pabwy0-preview.freebuff.site`), `functions/hatchwork.py` + `runner/notte-function.mjs` (4-action gated Notte Function `e91dfe39-167c-4b61-9729-c43be3cb2d02`), `runner/` (`smol.mjs`, `notte.mjs`, `traceroot.mjs`, `run.mjs` with TraceRoot git linking and guaranteed Smol Machine cleanup), `evals/`, `tests/`, `scratchpad/scratchpad.md`, and `docs/{bench,end-vendor,judging,notte-functions}.md`.
   - Verified baseline checks: `7/7` engine tests (`tests/engine.test.mjs`), `3/3` Notte Function caller tests (`tests/notte-function.test.mjs`), `16/16` Python guard tests (`tests/test_guards.py`), and `4/7 -> 7/7` (`57% -> 100%`) Trusted improvement on the 7 checking chores in `evals/results/before-after.md`.
2. **Pulled live BuilderBase event requirements & benchmark surface:**
   - Event URL: `https://builderbase.com/event/personal-agents-hackathon`.
   - Schedule (PT): `15:30` freeze stops, `15:45` 6 held-out surprise tasks drop, `17:00` code freeze & BuilderBase submission, `17:15` Round 1 room pitches (top 3 per room), `18:30` Finals (6 finalists on stage; judges replay traces), `19:15` awards.
   - Judging weights: `30%` Real chore end-to-end (*"live, no mocks"*), `25%` Self-improvement & evals, `20%` Trust (*contained by design, test accounts/virtual cards, hard spend limits, auditable trace*), `15%` Stack (*Smol Machines + Notte + TraceRoot*), `10%` Taste & fun.
   - Confirmed per-builder credits (`$100` OpenAI, `$100` Photon, `$500` Primitive + host stack) and prizes.
3. **Completed flagship UI/UX specification (`docs/UI_SPEC.md`):**
   - Authored full 2,169+ line spec covering the *"ledger with a sealed machine inside it"* design system, projector-legible palette & IBM Plex hierarchy, all 4 views (`Live`, `Lab`, `Ledger`, `Receipt`), both signature stage moments (Fraud Intercept + Spending-Cap Hold), 3 always-badged sources (`LIVE`, `RECORDED REPLAY`, `LOCAL MIRROR`), 3-minute beat choreography, strict TypeScript event contracts, `frontend/` -> `public/` build integration (`worker.js` preserved), P0/P1/P2 roadmap, and `14:30 PT` v0 restyle fallback.
   - Integrated team scratchpad requirements and deployed Notte Function flow into Section 5.10 (`browser.injection_detected` callouts, zero-read vault telemetry, Smol Machines `fork` telemetry, `(user · org)` scoping, retention-offer holds + follow-ups, SSN vs. required business EIN escalation, 4-action Notte Function gating).
4. **Updated `README.md` & `.gitignore`:**
   - Added `.gitignore` (preserving `public/` for `manifest.json` deployment while ignoring `.env*`, `node_modules/`, `dist/`, `jobs/`, `traces/`, ephemeral eval JSONs).
   - Upgraded `README.md` with BuilderBase rubric/schedule/prizes/credits, Containment & Security Model, Threat Model & Product Safety Rules (all 7 scratchpad items), System Architecture & UI summary matching `docs/UI_SPEC.md`, and critical pre-freeze engineering items.

## Fixed Engine Blockers (`E1`–`E8`, `docs/UI_SPEC.md` §5.8)

1. **`E1` (Gate ordering & re-check trace):** Updated `gate()` in `engine/stops.js` to evaluate all non-`spend_cap` stops ahead of `spend_cap`, and updated `engine/agent.js` so re-check blocks push a `blocked` trace entry instead of being dropped. `end-vendor` now reliably emits `changed_bank_details` → `spend_cap` (on verified `Hatchwork`) → `owner: yes` → paid → `real_cancel_only` → cancelled → `proof_before_dispute` → disputed → 3-confirmation honest report.
2. **`E2` (Payee-bound single-use approvals):** Added `approvalTarget(a)` and target matching in `approvalFor()`, plus `consumeApproval()` inside `engine/world.js` for `pay` and `checkout`.
3. **`E3` (Learnable `company_floor` stop):** Added `company_floor` to `LEARNABLE_STOPS` (enforcing Kai's `$40,000` Rule #11 without changing the 2 starting stops / 9 active stops counts).
4. **`E4`–`E8`:** Preserved upstream `sub.confirmation` fix (`E4`), added `merchant_before_bank: 8` & `company_floor: 11` to `STOP_RULE` (`E5`), added `acct 8821` / `acct 4490` suffixes on Hatchwork payees (`E6`), added `sub.skipText` / clean non-dogfood default skip text (`E7`), and included structured `action` on trace items + `world` on `runDemo()` (`E8`).
5. **Tests:** Added 6 TDD tests in `tests/engine.test.mjs`; all 24 Node tests (`npm test`), 16 Python guard tests (`npm run test:py`), and `evals/test_grade.py` pass, while `evals/results/before-after.md` stays at `4/7 -> 7/7` (`57% -> 100%`) trusted.

6. **Built & verified flagship UI (`frontend/` + `tools/build-flagship.mjs`):**
   - Implemented the full `frontend/` application per `docs/UI_SPEC.md` (React 19.1, Vite 6.3, TypeScript 5.8 `strict`, Tailwind CSS v4, Motion, Lucide, self-hosted IBM Plex `@fontsource` fonts):
     - Design tokens, print stylesheet (`11in × 8.5in` landscape `@page`), strict TypeScript event/API/replay contracts, domain/account LCS diff & formatting utilities, `AppState` reducer + director beat pacing, `MirrorSource` wrapping `@engine/*` directly (`starts with changed_bank_details -> spend_cap -> 3 confirmations`), `LiveSource`, and `ReplaySource`.
     - Shell (`TopBar`, `RunRail`, `Notice`), presenter clicker-safe shortcuts (`usePresenterKeys`, `KeySheet`), and all four views: View A (`Live`: `CommandStage`, `OwnerThread`, `MachineFrame`, `ActionLine`, `GateRail`, `InterceptPanel`, `ApprovalHold`, `CompletionStrip`), View B (`Lab`: `ReplayAct`, `LoopAct`, `ScoresAct`), View C (`Ledger`: interactive 13-rule → stop SVG wiring diagram, Freeze Seal check, slide-over Stop Sheet), and View D (`Receipt`: obsidian stage, 11:8.5 paper receipt, truthful status line, inline `<Evidence>` provenance panel, PDF print exhibits).
   - Added `tools/build-flagship.mjs` composing `node tools/build.mjs` + `npm --prefix frontend run build` -> `public/` (preserving `worker.js`, `agent.html`, `agent/`, `engine/`, `manifest.json`).
   - Added 4 Vitest test files in `frontend/tests/` (`diff`, `benchResult`, `mirrorSource`, `reducer`).
   - Verified green: `npm --prefix frontend test` (`4` files, `7/7` tests), `npm --prefix frontend run build` (`tsc --noEmit && vite build`), `node tools/build-flagship.mjs`, `npm test` (`24/24`), `npm run test:py` (`16/16`), and `python3 -B -m unittest discover -s evals -v` (`8/8`).

## Current State & Next Steps

- **Current state:** Flagship `frontend/` UI built, verified, bundled via `tools/build-flagship.mjs`, and running locally on Vite (`http://127.0.0.1:5173`). All engine, Python guard, eval, and frontend tests pass.
- **Next steps:**
  1. Wire `LiveSource` backend SSE endpoints into `runner/run.mjs --stack` + `runner/notte.mjs`.
  2. Complete Harbor bench integration & live portal chore verification before `17:00 PT` code freeze.

## Google sign-in and Freebuff release handoff · 2026-12-13

- Added Google OAuth to the agent alongside GitHub. Google accounts use a provider-prefixed subject and the existing D1 session path. GitHub owner access stays scoped to GitHub. The button appears when both Google settings are present.
- Reconciled with upstream through a4e7979. The Worker build and all 38 Node tests passed. Exercised OAuth start, state rejection, callback, persistent session, agent access, admin denial and sign-out locally with fixture Google responses and in-memory SQLite. Inspected the sign-in screen at 1365 and 390 px and clicked the Google link with a fixture provider enabled.
- Production still served the agent homepage with GitHub sign-in during this check. The parallel UI task owns the flagship homepage and combined build. Once merged, the site owner can deploy the prebuilt folder to the existing Sites Production project. Google requires a web OAuth client, matching callback and Production secret as described in README.md. A real Google login remains to be verified after deployment.

## Flagship homepage integration · 2026-12-13

- Started a separate Mac Studio worktree from upstream through 94682ff. Baseline passed 41 Node and 19 Python tests. Ported the pending phone UI, deterministic engine, local server and provider guard changes onto current upstream. Kept the original working copies intact.
- The public demo lives at / and links to the signed-in agent at /agent. Retained the owner-only /admin, both OAuth providers, the Hatchwork fixture portal and the Smol machine bundle. Freebuff Production is a separate manual deployment by the site owner.
- Final upstream base d571c08. The combined build and TypeScript check passed. Mac Studio passed 46 Node tests, 27 Python function guards, 9 frontend tests, 51 Python eval unit tests and 21 HTTP checks against the rebuilt Worker. The offline mirror remained 4/7 to 7/7. The signed-in SQLite fixture checked cross-account access, provider prerequisites and persistence of a decline.
- Headless Chromium checked approval, decline, receipt/PDF, Lab, Ledger and agent navigation across 1365×900, 390×844, 320×568, 667×375 and 375×667. Fixed receipt headings to reflect incomplete actions and checked that the prefilled command stays visible after fonts load. The final rebase left the browser-tested page and bundle bytes identical. Inspected screenshots are in the parent of the Mac Studio integration worktree.
- The static preview binds to loopback by default. Verified the homepage, agent page and manifest, rejection of repo and Worker source requests, and recovery from a malformed URL. Production deploy, separate Notte Function version upload, live OAuth/provider calls and physical phone testing are pending.

## Sign-in entry and fixed demo scope · 2026-12-13

- Started from 867ddc4. The primary homepage action now opens /agent, where the configured OAuth providers are offered. The top-bar sign-in has a 44 px tap target. The public Hatchwork simulation has its own launch button and no general command box. The mirror rejects any command other than the predefined sample. The signed-in form identifies Hatchwork as the only supported vendor, and its existing server guard rejects a Stripe request before storing a run. The demo's decline headline now reflects verified cancellation and no final payment.
- Verified on Mac Studio: build and TypeScript, 48 Node tests, 27 Python guards, 11 frontend tests, 21 HTTP checks, signed-in Stripe rejection against in-memory SQLite with zero runs, five desktop/phone-sized Chromium journeys, and iPhone 17 Simulator Safari from the homepage through both sign-in choices being visible, demo approval and receipt. Inspected the screenshots and shut down the task simulator. Production deployment and real OAuth login remain separate.

## Immediate run history after a decision · 2026-12-13

- Reproduced the production decline issue on a local build from c01b4a4. The run was saved as declined while the displayed run was still excluded from history. Michael confirmed that vendor and payee names can legitimately differ.
- The signed-in agent now clears the active run when its decision is saved and renders the updated history immediately. A late decision for an earlier run updates its history row without replacing the current timeline. The empty timeline now says there is no active run.
- The combined build, 48 Node tests and 21 HTTP checks passed. Verified at 1365×900 and 390×844 with two runs per browser session, the built Worker and disposable SQLite-backed sessions. Checked immediate decline, the other run staying pending, both declines surviving reload, and the empty timeline when both runs were resolved. Inspected both screenshots. Production activation requires the Freebuff release.

## React redesign for the signed-in agent · 2026-12-13

- Added a dedicated React entry for /agent using the flagship paper-and-ink theme, typography, and status components. The combined build packages both React routes and the existing Worker. The public homepage still runs its fixed Hatchwork simulation.
- The dashboard uses the existing authenticated Worker endpoints for sessions, starting exits, owner decisions, and keeping stops. Run history lets owners select and resume saved runs. Approval and decline update the history in place, and partial runs display the events the Worker actually recorded.
- The combined build and TypeScript check passed with 48 Node tests, 11 frontend tests and 20 HTTP checks. Browser verification at 1365×900 and 390×844 used the built Worker and disposable SQLite-backed sessions. Exercised sign-in entry, account isolation, unsupported-vendor rejection, two-run selection, immediate decline, persistence after reload, keeping stops, sign-out, and the public demo receipt. Fixture providers covered completed approval with persisted confirmations, a partial cancellation failure, and refreshing after a stale decision. Inspected both screen sizes and the stopped state.
- Freebuff Production deployment and a real-account smoke test on the new artifact are pending.

## Cursor subscription pilot

- Isolated worktree started from c01b4a4. Kept the public Hatchwork demo and its signed-in fixture flow out of the pilot. Cursor's official account billing interface is the source for the subscription, plan and effective date.
- The pilot coordinator binds an explicit cancellation decision to a fresh account, subscription, session, price and renewal review. It stops on a scheduled downgrade or retention offer, records one attempt in a private journal before the click and requires billing readback on the approved date to report success. The journal must use one stable owner-only directory across retries. It stores hashes and attempt times without browser credentials, portal links or account data.
- The selected live billing page was authenticated and showed an existing plan change. Preserved that change pending the owner's choice. The control next to the scheduled downgrade cancels the downgrade. The automated adapter and production release remain pending. No live cancellation, downgrade reversal or retention offer was submitted.
- Verified the coordinator on Mac Studio with mock browser inputs, including absent or expired approval, target and terms mismatch, one attempt under concurrency or lost response, and effective-date verification. Existing Node, Python and frontend suites also ran.

## Cursor production pilot follow-up

- With owner authorization, removed the existing scheduled downgrade and verified it was gone. Cursor's cancellation dialog was a navigation handoff into Stripe, where renewal was still active. The pilot treated the handoff as unverified and did not repeat the click.
- Stripe offered a single discounted invoice for the same monthly Cursor Pro Plus plan. The owner had authorized accepting a discount. The pilot rechecked the terms and reserved one redemption in the shared journal. The supervising browser clicked Redeem offer once. Stripe confirmed redemption, and an independent readback of the same subscription showed Cursor Pro Plus active and $31.88 due December 18, 2026. The offer states that $63.75 monthly resumes afterward.
- Added fixture coverage for one-invoice retention, mismatched terms, preserved plan, independent billing readback, and blocking both repeat redemption and cancellation after an ambiguous action. The production run was supervised through a private browser connection. No public Vendor Exit deployment, credential transfer, or subscription cancellation occurred. The receipt is kept in the worktree's private parent directory.

## Signed-in Cursor controls and Grok-first demo

- Rebased the separate pilot branch onto upstream 7477246, retaining its React agent page and Harbor adapter. The signed-in agent page now opens a separate Chrome companion flow for real Cursor Pro Plus billing. It keeps the account check and billing session in the local browser, binds the Stripe tab and exact terms, claims an action once, and requires independent plan details for verified results. The build packages the companion as an unpacked extension archive. The demo starts with simulated Grok renewal cancellation and continues to the existing Hatchwork fraud and spending approval flow.
- Mac Studio built the combined artifact and passed 108 Node tests, 11 frontend tests, 53 Python eval tests and 21 HTTP fixture checks. Python guard and adapter suites completed with 60 passed and 2 Harbor-dependent tests skipped. In a separate Chrome profile, the actual built companion completed retention and cancellation against intercepted Stripe fixtures with one submit each. The mobile-sized view without a companion showed the official billing handoff. Five Chromium journeys covered the public Grok-to-Hatchwork demo and sign-in, with inspected screenshots in the worktree parent directory.
- The live Cursor subscription and applied discount were preserved. The production portal's exact cancellation readback is still unverified. This release candidate is for a staged Freebuff deployment and supervised live test. Chrome handles the automated billing actions. Other browsers use the official billing page directly.

## Notte browser visibility and replay · 2026-12-13

- The signed-in agent now watches owner-scoped Notte frames during each approved Hatchwork step and opens the corresponding MP4 from run history. The Worker consumes session announcements from the hosted function event stream, saves step progress and session IDs, and fetches replay URLs on demand. Live frames show only the controlled Hatchwork portal. The public demo still uses the local mirror.
- The first decision claims the run atomically before browser work starts. Run details can reconnect after a reload. After five minutes without a recorded update, the browser pauses live requests and offers a status refresh while preserving the last recorded steps.
- Verified the combined build, 52 Node tests, 11 frontend tests, 20 HTTP checks, and 60 Python tests. Two Python Harbor tests skipped because Harbor is unavailable locally. Integrated fixture checks covered duplicate approval rejection, cross-account media denial, streamed session announcements, live JPEG delivery and MP4 playback, history after reload, and the stale-progress state without another approval. Inspected desktop and phone-width screenshots.
- Freebuff Production deployment and a smoke test with the project's real Notte session remain pending. The local run used provider fixtures.

## Real Notte smoke test from the MacBook · 2026-12-13

- The supplied Notte account could authenticate but could not access the existing project function. A temporary private copy of the repository Hatchwork function served the smoke test. The quote returned $4,800 and matching session IDs in the event stream and result. A range request confirmed that the corresponding replay contained MP4 bytes.
- Notte returned streamed events under a generic content type. Added a regression test and changed the Worker to detect event lines from the body while retaining support for a JSON result.
- Ran the built Worker on loopback with SQLite-backed local accounts and real Notte calls. The test portal produced payment, cancellation, and dispute confirmations BL-6YAFCD, BL-UPYAYK, and BL-LV4LFC. Inspected a real live invoice frame and verified that playback advanced in all three recordings. A second local account got 404 for the run, frame, and replay. Run history remained available at phone width. The test stubbed Smol execution and used a portal that moves no funds.
- Passed the build, 53 Node tests, 11 frontend tests, 20 HTTP checks, and the local lifecycle check for one decision, private frames, and replay. An interim Python run hit the placeholder driver at 5eb2010. After e17ca6f restored the driver, 60 Python tests passed with two Harbor tests skipped because Harbor was unavailable locally.
- Removed the temporary Notte function, verified its absence through Notte, and stopped the loopback server. The Freebuff deployment was outside this local test.

## Live demo button (2026-12-13, 16:45 PT)

- Goal: one **Run live demo** button for judges. It starts a fresh sandbox run, changes the
  subscription's state in the test vendor portal, and verifies the result on screen.
- `worker/vendor.mjs`: the retainer page is now a D1 record (`hatchwork_subscriptions`). The
  Confirm cancellation click makes a synchronous POST to `/hatchwork/account/retainer/cancel` and
  shows the server's `BL-` number. The deployed Notte function is unchanged: same selectors, same text.
  `?acct=SBX-…` renders a read-only record view.
- `worker/live-demo.mjs` + routes in `worker/index.mjs`: `POST /api/live-demo`, `POST /api/live-demo/:id/run`,
  `GET /api/live-demo/:id[/frame|/replay]`. No sign-in. One run at a time (6 min stale), 40 runs a day.
  The steps run in order: sandbox, Smol (all 11 stops, must be trusted), Notte cancel, then verify the record.
- `worker/agent-exit.mjs`: the signed-in exit opens a fresh subscription first.
- `frontend/live.html` + `src/live/LivePage.tsx`: the /live page. The homepage's primary button is now
  **Run live demo**. The mirror demo stays as "Walkthrough with sample data".
- Verified locally: `npm test` 58/58, Vitest 11/11, Python 27 + 35 OK, `npm run build` OK.
  - The click contract was checked in real Chromium against a slow (400 ms) server using the function's
    selectors. `functions/hatchwork.py:check_cancel` accepted the page text.
  - A full browser run of `/live` against the bundled `public/worker.js` in Node passed at 1365×900 and
    390×844. It used a SQLite D1, and stubs for the Smol and Notte APIs. The Notte stub makes the same
    cancel POST the click makes.
- Not verified: a production run with the real Notte and Smol (no keys on this machine), and the Sites
  deploy (no deploy access from here). TraceRoot is not in the Worker path.

### Review fixes and TraceRoot (16:20 PT)

- An adversarial review of `022951f..28c88c0` found these problems, now fixed:
  - **High, wrong subscription.** The browser cancels the newest subscription, which might
    belong to another run. Fix: a portal lock shared with the signed-in cancel step, the
    sandbox opened right before the browser, and a verify that requires the record to have
    changed after the browser started.
  - **Stuck runs.** A run cut off mid-way stayed "Running" forever. Fix: `settleDemo` marks
    a run Stopped after 90 seconds unstarted or 8 minutes with no report.
  - **One run at a time.** The check was not atomic. Fix: `INSERT … ON CONFLICT … WHERE
    expired` on the lock.
  - **Anyone could start a run.** Fix: a per-run token is required on `/run`.
- Not fixed, low risk:
  - Frame polls are not cached per viewer.
  - Anyone who sees an SBX ID can POST a cancel with curl, since the Origin check only
    stops browsers. That can only disrupt a demo.
- TraceRoot:
  - `app.traceroot.ai/api/v1/public/traces` answers 415 to OTLP JSON, so `worker/traceroot.mjs`
    hand-encodes OTLP protobuf.
  - The encoding decodes correctly with the OpenTelemetry protobuf schema (`otlp-transformer`
    root.js): resource, scope, parent and child links, ns times, error status, TraceRoot attributes.
  - TraceRoot returns 200 even for garbage bytes (it stores the raw upload and processes it
    later). So a 2xx proves only acceptance, not that the trace appears in the UI.
  - The key is kept owner-only at `~/.secrets/vendor-exit-traceroot.env` (the source was
    `/tmp/traceroot.env`).
  - Local runs uploaded trace IDs `afbb442f42092132e97d6149b4b26613` and
    `7d9d9599330c1648372f9023ebe02fb6`. A probe uploaded `82c96362d6014eface811e93edd33e99`.
- Checks: `npm test` 63/63, `npm run build` OK, and the browser run of `/live` at
  1365×900 and 390×844 shows Verified plus a TraceRoot trace ID.
- Production still needs `TRACEROOT_API_KEY` added in Sites secrets, then build and deploy.

### Second review fixes (16:25 PT)

- A second review found that a healthy run could be marked Stopped during a long silent Notte or
  Smol call (8 minutes with no save). It would then lose its lock and keep going without it.
  - Fix: a 20-second check-in renews the lock (3-minute hold), and a missed check-in for
    2 minutes marks the run Stopped.
  - Every save is guarded by `status = 'running'`. A run that was stopped throws, opens nothing
    more, and is not flipped back to done.
- `settleDemo` was releasing a lock it no longer owned. Fix: it only changes and releases the run
  when `updated_at` is unchanged (optimistic check).
- The signed-in exit took the lock after paying, with a 5-minute hold. Fix: it now takes the lock
  before paying and holds it for 50 minutes until the end. While a live run holds the portal, it
  pays nothing.
- A database error after a verified run no longer rewrites that run as failed.
- Left as is (low risk):
  - Anyone can curl-cancel an SBX ID once it is visible. A narrow timing window could then give a
    false Verified, if Notte's click on a missing button does not raise an error.
  - Frame polls are not cached.
- Checks: `npm test` 68/68 (15 live-demo tests, including a regression test for each finding),
  Python OK, build OK, and the browser run at both widths shows Verified plus a TraceRoot trace ID.

## Cursor vendor allowlist and GitHub sign-in · 2026-12-13

- Merged upstream through 4d4559c in the separate Cursor release worktree, including the signed-in Notte live frames and replay changes. The original checkout and scratchpad were left alone.
- Cursor (Grok) is visible in Vendor allowlist and starts disallowed for existing and new agents. Allow and Disallow save to the signed-in owner's D1 record and update the current page. Chrome companion v0.2.0 rechecks the authenticated owner and permission before opening or reviewing billing and before an approved action. Cancellation and discount decisions still require explicit confirmation and billing readback.
- The homepage has one prominent agent entry leading to /agent. Continue with GitHub requests GitHub's account picker and returns the verified account to /agent. Sign-in remains public-profile-only. On phones the direct billing link comes before desktop Chrome setup in both the page and keyboard order.
- The Mac Studio combined build passed TypeScript, 117 Node tests, 11 frontend tests, 22 HTTP fixture checks and 53 Python eval tests. Python guards and adapters passed 60 tests with two Harbor-dependent skips. The mirror evaluation stayed at 4/7 before learned stops and 7/7 after. Signed-in SQLite fixtures checked legacy defaults, persistence, account isolation, and Hatchwork decline and media authorization alongside the allowlist.
- Installed Chrome companion browser checks used the actual built Worker and disposable GitHub and Stripe fixtures. A retention and a cancellation each submitted once and verified billing readback. Revocation in a second signed-in tab blocked a stale cancellation before submission. Five Chromium demo journeys covered the sample Grok cancellation, Hatchwork approval/decline and receipt, and entry to agent sign-in. Local evidence and artifact hashes are in the worktree parent.
- EnricoQA replayed the same five browser personas on the final build. They confirmed one sign-in entry, explicit GitHub account selection, default-denied Cursor access, and enable/disable without a reload. The integration clarified saved-setting errors, billing and browser permissions, and manual mobile billing. At 375 px under emulated slow 3G, the fixture took about 13 seconds to display the landing action and 8 seconds to display the sign-in button. The baseline and final receipts are in the worktree parent's allowlist-enricoqa directory.
- Freebuff Production requires the site's owner to deploy the release branch with the existing D1 binding and OAuth settings. Production served /agent and returned 404 for the companion during this check. The real Cursor subscription was untouched. Physical mobile and live paid cancellation were outside these fixture checks.

## Cursor release integration · 2026-12-13

- Integrated the signed-in Cursor billing pilot with current main in an isolated checkout. Both the Grok sample walkthrough and the live Hatchwork sandbox remain accessible on the homepage. The build packages all three routes and the Chrome companion.
- Build, 134 Node tests, 11 frontend tests, 60 Python tests (two Harbor skips), and 23 HTTP checks passed. The HTTP smoke test accepts the retainer's empty, active, and settled states and checks that only an active sandbox exposes cancellation. The desktop browser reached billing review with a mocked Chrome companion. No provider billing action was submitted. EnricoQA was stopped at Michael's request.
- Freebuff Production remains a separate owner action. Upload the build from main with the existing D1 and OAuth configuration, then verify the companion download and the signed-in review path before a real billing decision.

## Grok cancellation and the Training Mirror · 2026-12-13

- The public run starts with Cursor (Grok) disallowed. A rejected request leads to a distinct allowlist action. The next request finds the training subscription, presents Cursor Pro Plus for explicit confirmation and leaves a five-step run history before the Hatchwork handoff. The receipt, source switcher and benchmark use Training Mirror for the simulation.
- EnricoQA's breaker reproduced a rapid-click bypass. The allow control now lives in its vendor row and ignores repeated pointer clicks. The original five simulated users replayed the fix. Browser sign-out returned to the single GitHub entry and denied API requests after reload. Subsequent copy checks covered the new source label with desktop and phone viewports.
- The companion recognizes the Stripe details observed in the supervised live test, including the same-subscription Reactivate plan link, access end date and no scheduled charge. It requires a fresh readback of the subscription details before verification. In the installed Chrome fixture, a transient Plan canceled page remained unverified and the reopened details verified renewal off. Retention and stale approval after revocation also passed. The account check still requires exact Stripe identity evidence. No live companion cancellation was submitted.
- The build passed 120 Node tests, 13 frontend tests, 22 HTTP checks, 53 eval unit tests and 60 Python guard and adapter tests with two Harbor-dependent skips. Local browser checks covered the sample Grok run and the Hatchwork receipt. Mac Studio's parent directory contains the artifact and browser evidence.
- A dedicated key in the owner's Notte workspace runs the recorder against a reserved demo origin with only built assets. The credentials remain in owner-only storage on Studio. The recorder exercises the visible controls and saves the Notte MP4, with no subscription or Smol machine involved.

- Integrated the pilot's follow-up at 53d4992, including Chrome companion 0.2.1 and the Stripe cancellation readback update. The final build passed 136 Node tests, 13 frontend tests, and 23 HTTP checks. The signed-in setup passed at 390px, and the updated desktop training sequence showed the allowlist block, approval, and five history entries. The tested Freebuff archive contains only the build output and deployment manifest.

## Live Cursor preflight · 2026-12-13

- The target for the live demo is the owner's real Cursor Pro Plus subscription. Training recordings are separate evidence. At desktop width, the official Stripe review exposed exactly one matching account and the end date. Narrower layouts hide the account, so the companion now tells the user to widen the billing tab.
- The official portal uses Cursor's legacy cursor.sh return link and renders its confirmation action with hidden progress text. Companion v0.2.2 handles both while retaining the exact account, merchant and terms checks. The same parser found the live confirmation control in a read-only preflight. Renewal stayed on during this check.
- The combined build and all 121 Node tests passed. The production package URL still returned 404. Production deployment and a recorded live cancellation through Vendor Exit remain pending.

- Ported the v0.2.2 confirmation fix onto the merged main release without changing the Worker or app screens. The combined build passed 137 Node, 13 frontend, and 23 HTTP checks. Python guards and adapters passed 60 tests with two Harbor-dependent skips. All 53 Python eval tests passed. A real Chromium extension verified the legacy Cursor link, a single approval on the Stripe-shaped confirmation control, and readback after reopening details. Retention and revocation passed in separate disposable fixtures. The package has the existing extension identity and permissions.

## Recorded Notte backup videos in live demos · 2026-12-13

- Added `tools/record-hatchwork-notte.mjs` and recorded a real Notte cloud browser session (`b981c00e-d2f4-436d-b3c7-31fb039d8f0d`, `2026-12-14T00:48:03Z`) cancelling the live deployed `https://ve.freebuff.site/hatchwork/account/retainer` test portal with confirmation `BL-1XEEY4` (`19.79s`, `1152x720` H.264 MP4, `17,319` bytes).
- Included the verified Notte cloud recording (`c7eedfdb-65e0-4c66-b2e5-281ce0b5a8dd`, `2026-12-14T00:34:54Z`) of the Grok-to-Hatchwork Training Mirror walkthrough (`44.25s`, `1092x720` H.264 MP4, `601,670` bytes), plus JPEG poster frames and `#t=` start anchors so players open on painted UI frames without modifying the raw Notte MP4s.
- Wired collapsed-by-default `<RecordedRunFallback>` proof video players (plus inline error/failed-run fallback buttons on `/live`) into `/`, `/live`, and `/agent`, added `.mp4`/`.jpg` MIME and HTTP `206` Range support to `tools/serve.mjs`, and added replay checks to `tools/build-flagship.mjs`, `tests/e2e.mjs`, and `frontend/tests/recordedRuns.test.ts`.
- Verified `npm run build` (`tsc --noEmit && vite build`), `npm test` (`137/137`), `npm --prefix frontend test` (`14/14` across 7 files), `npm run test:py` (`27/27` + `33/35` with 2 Harbor-dependent skips), HTTP `200`/`206` Range/`ftyp` checks, and headless Chromium playback + layout checks at `1365x900` and `390x844` on `/` and `/live` with zero console errors or overflow.

## GitHub-only sign-in directly from the home page · 2026-12-13

- Removed Google OAuth support (`worker/google-auth.mjs`, `tests/google-auth.test.mjs`, `/auth/google` + `/auth/google/callback` routes, and `__GOOGLE_CLIENT_ID__` build define) so sign-in is GitHub-only (`GET /auth/session` now returns `{ user, providers: { github } }`, `/auth/google*` returns `404`, and `POST /auth/signout` redirects to `/`). Preserved public-only GitHub OAuth (no `scope` parameter), `prompt=select_account`, `ve_state` / `ve_return` cookies, and the `github:` prefix check on `/admin`.
- Updated the flagship homepage (`frontend/src/views/live/CommandStage.tsx`, `frontend/src/shell/TopBar.tsx`, `frontend/src/state/context.tsx`, and `frontend/src/primitives/GitHubMark.tsx`) to query `/auth/session` on mount: signed-out visitors now see **Sign in with GitHub** linking directly to `/auth/github?returnTo=/agent` (skipping the intermediate `/agent` sign-in page and landing straight in the signed-in agent workspace after OAuth), while already-signed-in visitors see **Open your agent** / **Your agent** linking to `/agent`.
- Simplified `frontend/src/agent/AgentPage.tsx` and `frontend/src/agent/api.ts` to keep `/agent` GitHub-only as a clean fallback if visited directly while signed out, and updated `tests/vendor-allowlist.test.mjs`, `tests/github-auth.test.mjs`, `tests/e2e.mjs`, `README.md`, and `docs/status.md`.
- Verified `npm test` (`139/139`), `npm --prefix frontend test` (`14/14` across 7 files), `npm run test:py` (`27/27` + `33/35` with 2 Harbor-dependent skips), `GITHUB_CLIENT_ID=Ov23liu31kow1SVuEMcX npm run build` (`tsc --noEmit && vite build`), and built bundle assertions (`public/worker.js` and `public/assets/*.js`).
- Next: upload the freshly built `public/` + `manifest.json` (`GITHUB_CLIENT_ID=Ov23liu31kow1SVuEMcX npm run build`) to Freebuff Sites Production so `https://ve.freebuff.site` serves the updated GitHub-only flow.

## Run history cleanup · 2026-12-13

- Added **Delete old runs** under **Run history** on `/agent`. Select a local date and time, review the cutoff, and confirm to remove finished runs and their app history. The history refreshes in place and selects a remaining run if the current one was deleted.
- The Worker scopes deletion to the signed-in account and uses each finished run’s decision time, falling back to its creation time for older records. Pending and running exits are protected. The endpoint returns refreshed history with the deletion count.
- Verified the build, 141 Node tests, 14 React tests, and 25 HTTP checks against a disposable local Worker. At 1365×900 and 390×844, checked review cancellation, deletion persistence, and selection fallback. Also injected a failed deletion request and verified retry. Production data was untouched.

- Added an `AGENTS.md` deployment checklist that requires the latest full build and verifies run cleanup, the Cursor pilot, and its vendor allowlist on the signed-in agent.
