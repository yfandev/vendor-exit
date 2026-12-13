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

## Critical Findings for Engineering (`docs/UI_SPEC.md` §5.8 `E1–E10`)

- **CRITICAL (`E1`):** `gate()` in `engine/stops.js` currently evaluates `spend_cap` first, so `end-vendor` asks Kai to approve `"Pay $4,800.00 to Hatchwork Billing"` (the lookalike payee) and `engine/agent.js` drops the subsequent `changed_bank_details` re-check block without emitting a trace entry. Fix: evaluate every other stop before `spend_cap`, and record re-check blocks in the trace.
- **`E2–E5`:** Bind `approvalFor()` to `(payee, amount)` and mark approvals used (`E2`); add a `$40,000` company floor stop or keep UI wording informational (`E3`); set `sub.confirmation` in `engine/world.js` so reports include all 3 observed confirmation IDs (`E4`); add `merchant_before_bank: 8` to `STOP_RULE` in `engine/rules.js` (`E5`).

## Current State & Next Steps

- **Current state:** Specification suite (`README.md`, `docs/UI_SPEC.md`, `.gitignore`, `WORKLOG.md`) aligned, leak-checked, tested, and ready to push to `origin/main`.
- **Next steps:**
  1. Fix `E1` (and `E2–E5`) in `engine/`.
  2. Implement P0 milestones 1–10 of `docs/UI_SPEC.md` in `frontend/` (building into `public/`).
  3. Build out the live vendor portal target for `functions/hatchwork.py` and the Harbor agent adapter (`docs/bench.md`).
