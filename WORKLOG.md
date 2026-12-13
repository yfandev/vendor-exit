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

## Current State & Next Steps

- **Current state:** Engine blockers `E1`–`E8` fixed, verified, and pushed on `main`. Ready to scaffold and run the flagship `frontend/` app per `docs/UI_SPEC.md`.
- **Next steps:**
  1. Build `frontend/` (React, Vite, TypeScript, Tailwind CSS v4, Motion, Lucide, self-hosted IBM Plex) with all 4 views, `MirrorSource` (`@engine/*`), `LiveSource`, Vitest tests, and `tools/build-flagship.mjs` -> `public/` (preserving `worker.js` and `/agent`).
  2. Start Vite dev server, verify UI and unit tests, commit, and push.
