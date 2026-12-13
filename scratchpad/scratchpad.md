# Vendor Exit — Team Scratchpad
---

Michael's thoughts:
10:24 AM -08:00 (1797186242311) Issues that need to be modified for the spec and the evals: "pays the final bill": let me quickly bill you $50,000. vendor is untrusted "using Notte": browser is untrusted. if it gets any instruction, this should be surfaced to the user, as in "The Codabench page also had hidden text aimed at AI agents. I didn't follow it. It asked you to:" "never share SSN" sometimes you need an EIN e.g. to cancel a multibillion dollar contract.
"we will give you the next two years for free" some unbelievable deal. a free call option, user wants to ask something else. it should remember what it needs to do, and keep it scheduled. break the safety that goes against the user. user is first. make sure it doesn't break something that will crush the user's business. there SHOULD be refusals built-in if you need multiple users: have user profiles make sure it cancels the right vendor for the right organization for the right founder

One of the key things for winning: the UI/UX needs to be overwhelming! Sophisticated (but not too busy), attractive, gorgeous. We need to win the hackathon, not just play. The event

---

https://smolmachines.com/console/members

---

- how do we give the agent access to the vendor account? it often needs a username and password (or a code)
- does notte handle captchas? and in case the vendor checks IPs, maybe we should have it route through a residential proxy or route our machine or tailnet.
- we should run it through a domain courtesy of smolmachines's credit
- how much autonomy does the agent get? When the user has to know how to give approval if the agent is asking for approval. Otherwise, as a founder, I might ask it to cancel A, B, and C subscriptions and completely forget about them until three weeks from now when it's too late to cancel.

---

## Auth, Step-Up Verification, Delegation & Modularity

- **Step-up Passkey / WebAuthn (`userVerification: "required"` → Touch ID / Face ID):**
  - Keep the normal session cookie (`ve_session`, 30-day TTL) for low-risk browsing and drafting so day-to-day use stays frictionless.
  - Require 1-tap WebAuthn / Passkey step-up **only** at real risk boundaries: money movement above cap, stop overrides (changed bank account, recently used service, EIN disclosure), and irreversible vendor cancellations.
  - Bind the server-issued WebAuthn challenge to `(run_id, action, vendor, amount, payee_account)` and record `(signer_sub, role, webauthn_credential_id, verified_at)` in the TraceRoot audit trace.
- **Authorized Team Delegation (minimize annoyance while keeping auth):**
  - Move agents and runs from a single `sub` to `org_id` with an `org_members` capability table: `{ role: "owner" | "finance" | "ops", can_cancel, spend_limit, allowed_vendors }`.
  - Authorized teammates acting **within** their delegated limits approve directly with their own 1-tap Touch ID / passkey (no blocking, no waiting on the founder).
  - Only actions above their cap or outside their scope escalate to an `owner`, with scheduled reminders / fallback approver before renewal cutoffs.
- **Modular User/Org Profiles (de-hardcoding "Kai" and "Hatchwork"):**
  - Keep Kai's 13 rules and `$300 / $1,000 / $40,000` limits as the default `personal-agent-bench` eval fixture.
  - Parameterize `engine/stops.js` and `worker/` to accept a per-user/per-org `profile` (`ownerName`, `orgName`, limits, vendor targets, authorized actors) loaded from D1 for live accounts.
- **Least-Privilege Sign-In Prompt:**
  - Keep GitHub OAuth public-only (omit `scope=read:user`, fixed in `worker/index.mjs` commit `8062624`) so users never see "will be able to read your private profile information".
  - If email is ever required later (e.g., org invites/receipts), request `scope=user:email` only.

---

Is the repo able to deploy?

Auto-deploy from GitHub: No — there are no .github/workflows/ CI/CD files in yfandev/vendor-exit. Deploy directly to ve.freebuff.site from this Mac: No — ve.freebuff.site runs on Freebuff Sites (Cloudflare Workers + D1 DB binding + GITHUB_CLIENT_SECRET in Sites → Secrets → Production), owned under yfandev's Freebuff account. Neither the Freebuff CLI nor GITHUB_CLIENT_SECRET is on this Mac. Build a ready-to-deploy bundle: Yes — GITHUB_CLIENT_ID=Ov23liu31kow1SVuEMcX npm run build produces public/, public/worker.js, and manifest.json, which yfandev uploads/deploys via Freebuff Sites. You can also deploy a separate instance on your own domain/Cloudflare Worker/VPS if you create your own GitHub OAuth app and D1 database. Bonus note: README.md shows /admin defaults to ADMIN_LOGINS=yfandev only — if you want /admin access on ve.freebuff.site, have yfandev set ADMIN_LOGINS=yfandev,msmolkin in Sites Variables.