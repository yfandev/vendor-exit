# Gemini / Antigravity Instructions — Vendor Exit

Follow [AGENTS.md](AGENTS.md).

## Scratchpad Rule (Subagent-Only)
- **Do NOT read `scratchpad/*.md` directly in the main agent context.**
- When working on specs, evals, architecture, UI/UX, or product decisions, delegate reading `scratchpad/*.md` to a **read-only subagent** and have it return only concise bullets relevant to your exact task.
- Do not edit `scratchpad/*.md` via `git push`; use `https://scratchpad.smolkapps.com`.
