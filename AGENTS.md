# Agent Instructions — Vendor Exit

## Team Scratchpad Pickup (Subagent-Only)

Live team notes, spec adjustments, eval ideas, UX direction, and open product questions are auto-committed to `scratchpad/*.md` (primary file: `scratchpad/scratchpad.md`) from `https://scratchpad.smolkapps.com`.

- **Do NOT read `scratchpad/*.md` directly in the main agent context.**
- When working on specs (`docs/UI_SPEC.md`, `README.md`, `docs/end-vendor.md`), evals, architecture, UI/UX, or feature decisions, delegate reading `scratchpad/*.md` to a **read-only subagent**.
- Give the subagent your exact current task and scope, and instruct it to return **only** concise, actionable bullets that apply to that task — omit everything unrelated so the main agent context stays focused.
- **Do NOT edit `scratchpad/*.md` via `git push`** while teammates may be editing in `https://scratchpad.smolkapps.com`; make note edits in the live scratchpad UI so auto-commits stay conflict-free.
