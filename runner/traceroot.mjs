// Record every run with TraceRoot.
// Docs: https://traceroot.ai/docs/tracing/typescript-sdk . Needs TRACEROOT_API_KEY.

export function hasTraceRoot() {
  return Boolean(process.env.TRACEROOT_API_KEY);
}

// Wrap one run in a TraceRoot span tree. Without a key the run still happens
// and the trace is written to evals/results/trace.json instead.
export async function withTrace(name, fn, metadata = {}) {
  if (!hasTraceRoot()) {
    const trace = { name, metadata, offline: true, startedAt: new Date().toISOString() };
    const out = await fn();
    trace.endedAt = new Date().toISOString();
    trace.output = out;
    return { out, trace };
  }
  const { TraceRoot, observe } = await import("@traceroot-ai/traceroot");
  TraceRoot.initialize({ instrumentModules: {}, tags: ["vendor-exit"] });
  try {
    const out = await observe({ name, type: "agent", metadata }, fn);
    return { out, trace: { name, online: true } };
  } finally {
    await TraceRoot.shutdown();
  }
}
