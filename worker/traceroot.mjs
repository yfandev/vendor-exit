// Send one run to TraceRoot as an OTLP trace. TraceRoot takes OTLP protobuf only
// (it answers 415 to JSON), and the SDK needs Node, so the Worker encodes the
// few messages it needs by hand. Field numbers follow opentelemetry-proto
// trace/v1 and common/v1.
//
// Without TRACEROOT_API_KEY nothing is sent and the run says so.

const DEFAULT_ENDPOINT = "https://app.traceroot.ai/api/v1/public/traces";
const utf8 = new TextEncoder();

function varint(value) {
  let v = BigInt(value);
  const out = [];
  while (v >= 0x80n) {
    out.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  out.push(Number(v));
  return out;
}
const tag = (field, wire) => varint((field << 3) | wire);
const bytes = (field, data) => [...tag(field, 2), ...varint(data.length), ...data];
const text = (field, value) => bytes(field, [...utf8.encode(String(value))]);
function fixed64(field, value) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(value), true);
  return [...tag(field, 1), ...b];
}
const hex = (value) => value.match(/../g).map((pair) => parseInt(pair, 16));

// KeyValue { key = 1; AnyValue value = 2 }, AnyValue { string = 1; bool = 2; int = 3 }
function keyValue(key, value) {
  const any = typeof value === "boolean" ? [...tag(2, 0), value ? 1 : 0]
    : Number.isInteger(value) && value >= 0 ? [...tag(3, 0), ...varint(value)]
      : text(1, typeof value === "string" ? value : JSON.stringify(value));
  return [...text(1, key), ...bytes(2, any)];
}

function span(s) {
  const attrs = Object.entries(s.attributes || {}).filter(([, v]) => v !== undefined && v !== null);
  return [
    ...bytes(1, hex(s.traceId)),
    ...bytes(2, hex(s.spanId)),
    ...(s.parentSpanId ? bytes(4, hex(s.parentSpanId)) : []),
    ...text(5, s.name),
    ...tag(6, 0), ...varint(1), // SPAN_KIND_INTERNAL
    ...fixed64(7, s.startNs),
    ...fixed64(8, s.endNs),
    ...attrs.flatMap(([k, v]) => bytes(9, keyValue(k, v))),
    // Status { message = 2; code = 3 }: 1 ok, 2 error
    ...bytes(15, [...(s.error ? text(2, s.error) : []), ...tag(3, 0), ...varint(s.error ? 2 : 1)]),
  ];
}

// ExportTraceServiceRequest { ResourceSpans resource_spans = 1 }
// ResourceSpans { Resource resource = 1; ScopeSpans scope_spans = 2 }
// ScopeSpans { InstrumentationScope scope = 1; Span spans = 2 }
export function encodeTrace({ serviceName, spans }) {
  const resource = bytes(1, keyValue("service.name", serviceName));
  const scope = text(1, "vendor-exit-worker");
  const scopeSpans = [...bytes(1, scope), ...spans.flatMap((s) => bytes(2, span(s)))];
  return new Uint8Array(bytes(1, [...bytes(1, resource), ...bytes(2, scopeSpans)]));
}

export const randomHex = (n) =>
  [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");

const ns = (iso) => BigInt(Date.parse(iso)) * 1_000_000n;

// One trace per live run: the run is the agent span, each step is a child.
export function liveDemoSpans(demo, traceId) {
  const rootId = randomHex(8);
  const steps = demo.steps.filter((s) => s.startedAt);
  const start = steps[0]?.startedAt || demo.createdAt;
  const end = demo.finishedAt || new Date().toISOString();
  const failed = demo.steps.find((s) => s.status === "failed");
  const types = { machine: "tool", sandbox: "tool", browser: "tool", verify: "tool" };
  return [
    {
      traceId, spanId: rootId, name: "vendor-exit:live-demo",
      startNs: ns(start), endNs: ns(end), error: failed ? failed.text : undefined,
      attributes: {
        "traceroot.span.type": "agent",
        "agent.name": "vendor-exit",
        "traceroot.trace.tags": JSON.stringify(["vendor-exit", "live-demo", demo.status]),
        "traceroot.trace.metadata": JSON.stringify({ run: demo.id, account: demo.account, status: demo.status }),
        "input.value": "Cancel the Hatchwork retainer for the sandbox account.",
        "output.value": demo.steps.find((s) => s.key === "verify")?.text || failed?.text || demo.status,
      },
    },
    ...steps.map((s) => ({
      traceId, spanId: randomHex(8), parentSpanId: rootId, name: `${s.key}: ${s.title}`,
      startNs: ns(s.startedAt), endNs: ns(s.endedAt || end),
      error: s.status === "failed" ? s.text : undefined,
      attributes: {
        "traceroot.span.type": types[s.key] || "span",
        "tool.name": s.key,
        "output.value": s.text,
        "traceroot.span.metadata": JSON.stringify({
          status: s.status, machine: s.machine, confirmation: s.confirmation, record: s.record,
        }),
      },
    })),
  ];
}

export async function sendTrace(env, demo, call = fetch) {
  if (!env.TRACEROOT_API_KEY) return { state: "off" };
  const traceId = randomHex(16);
  try {
    const res = await call(env.TRACEROOT_OTLP_ENDPOINT || DEFAULT_ENDPOINT, {
      method: "POST",
      headers: {
        authorization: "Bearer " + env.TRACEROOT_API_KEY,
        "content-type": "application/x-protobuf",
        "x-traceroot-sdk-name": "vendor-exit-worker",
      },
      body: encodeTrace({ serviceName: "vendor-exit", spans: liveDemoSpans(demo, traceId) }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? { state: "recorded", traceId } : { state: "failed", status: res.status };
  } catch {
    return { state: "failed" };
  }
}
