If relevant to your task, have a read-only subagent read scratchpad/*.md and return only what applies (never read scratchpad/*.md directly in main context).
Always `git pull --rebase` before editing or committing/pushing, and run `npm test` so teammates' changes are never overwritten.

## Freebuff deployments

Build the latest `main` with `npm run build` and deploy `public/` and `manifest.json` together. Preserve the approved UI and its working flows in each deployment unless the requested change explicitly replaces them.

Verify these flows in the signed-in `/agent` before deploying, using disposable runs and billing fixtures:

- **Run history → Delete old runs** offers cutoff review and confirmation, removes only the owner's eligible finished runs, and refreshes the remaining history.
- **Vendor allowlist → Allow Cursor** enables the Cursor Pro Plus cancellation pilot. The Chrome companion downloads from `/agent/vendor-exit-cursor.zip` and the flow reviews billing terms before explicit approval.

After deployment, check that the signed-in controls are present and the Chrome companion downloads.
