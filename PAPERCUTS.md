# Papercuts

Small frictions hit while working. Not bugs to track; signs of where the workflow needs sanding.

- 2026-12-13: the MBP checkout's `main` sat 40+ commits behind `origin/main` with a dirty tree, and
  WORKLOG said work had moved to macstudio. Starting there would have built on stale code. Use a
  worktree off `origin/main`.
- 2026-12-13: TraceRoot's OTLP endpoint answers 415 to OTLP JSON (protobuf only), but answers 200 to
  garbage protobuf bytes. A 2xx does not prove a trace is valid; decode the bytes with the
  OpenTelemetry schema in `node_modules/@opentelemetry/otlp-transformer` to check.
- 2026-12-13: there is no local way to run the bundled Worker (no wrangler). The `/live` end-to-end
  check imported `public/worker.js` into a small Node HTTP harness with `node:sqlite` as D1.
