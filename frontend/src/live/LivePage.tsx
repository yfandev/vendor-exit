import { useCallback, useEffect, useRef, useState } from "react";
import { ALL_RECORDED_RUNS } from "../data/recordedRuns";
import { RecordedRunFallback } from "../primitives/RecordedRunFallback";

type StepStatus = "pending" | "running" | "done" | "failed" | "skipped";
type Step = {
  key: "sandbox" | "machine" | "browser" | "verify";
  status: StepStatus;
  title: string;
  text: string;
  record?: { account: string; status: string; confirmation: string; changedAt: string };
};
type Demo = {
  id: string;
  status: "ready" | "running" | "done" | "failed";
  account: string | null;
  trace: { state: "recorded"; traceId: string } | { state: "off" | "failed"; status?: number } | null;
  steps: Step[];
  browser: { status: "pending" | "starting" | "watching" | "closed"; hasSession: boolean } | null;
};
type Replay = { state: "processing" | "unavailable" | "loading" | "error" } | { state: "ready"; url: string };

const ID = /^[0-9a-f-]{36}$/;

async function call(path: string, init?: RequestInit): Promise<{ demo?: Demo; token?: string; error?: string; status: number }> {
  const response = await fetch(path, { credentials: "same-origin", ...init });
  const body = await response.json().catch(() => ({}));
  return { ...body, status: response.status };
}

const post = (path: string, body: object = {}) =>
  call(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const tone: Record<StepStatus, string> = {
  pending: "text-ink-4 border-hairline",
  running: "text-awaiting-edge border-awaiting bg-awaiting-wash",
  done: "text-verified border-verified-line bg-verified-wash",
  failed: "text-blocked border-blocked-line bg-blocked-wash",
  skipped: "text-ink-4 border-hairline",
};
const label: Record<StepStatus, string> = {
  pending: "Waiting", running: "Running", done: "Done", failed: "Stopped", skipped: "Skipped",
};

function LiveFrame({ id }: { id: string }) {
  const [frame, setFrame] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    let current = "";
    async function poll() {
      try {
        const response = await fetch(`/api/live-demo/${id}/frame`, { signal: controller.signal });
        if (response.ok && response.headers.get("content-type")?.startsWith("image/jpeg")) {
          const next = URL.createObjectURL(await response.blob());
          if (current) URL.revokeObjectURL(current);
          current = next;
          setFrame(next);
        }
      } catch {
        if (controller.signal.aborted) return;
      }
      timer = window.setTimeout(poll, 1000);
    }
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      if (current) URL.revokeObjectURL(current);
    };
  }, [id]);
  return frame
    ? <img className="w-full rounded-sm border border-obsidian-line bg-obsidian object-contain" src={frame} alt="What the Notte browser sees right now" />
    : <p className="text-sm text-on-obsidian-2" role="status">Waiting for the first browser frame.</p>;
}

function ReplayPlayer({ id }: { id: string }) {
  const [replay, setReplay] = useState<Replay>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/live-demo/${id}/replay`, { signal: controller.signal })
      .then((r) => r.json())
      .then((body: Replay) => {
        if (controller.signal.aborted) return;
        if (body.state === "ready") {
          const url = new URL(body.url, window.location.origin);
          if (url.protocol !== "https:" || url.username || url.password) return setReplay({ state: "error" });
        }
        setReplay(body);
      })
      .catch(() => !controller.signal.aborted && setReplay({ state: "error" }));
    return () => controller.abort();
  }, [id, attempt]);
  if (replay.state === "ready") {
    return <video aria-label="Notte replay of the cancellation" className="w-full rounded-sm border border-obsidian-line bg-obsidian" controls playsInline preload="metadata" src={replay.url} />;
  }
  const message = replay.state === "loading" ? "Loading the replay…"
    : replay.state === "processing" ? "Notte is still preparing the replay."
      : replay.state === "unavailable" ? "No replay is available for this run." : "Could not load the replay.";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-sm text-on-obsidian-2" role="status">{message}</p>
      {(replay.state === "processing" || replay.state === "error") && (
        <button type="button" className="agent-button text-sm" onClick={() => { setReplay({ state: "loading" }); setAttempt((n) => n + 1); }}>
          Check again
        </button>
      )}
    </div>
  );
}

export function LivePage() {
  const [demo, setDemo] = useState<Demo | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [showBackup, setShowBackup] = useState(false);
  const watching = useRef("");
  const backupRef = useRef<HTMLDivElement>(null);

  const openBackup = () => {
    setShowBackup(true);
    window.requestAnimationFrame(() => {
      backupRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  const watch = useCallback((id: string) => {
    watching.current = id;
    window.history.replaceState(null, "", `#${id}`);
    const tick = async () => {
      if (watching.current !== id) return;
      const got = await call(`/api/live-demo/${id}`).catch(() => null);
      if (got?.demo && watching.current === id) {
        setDemo(got.demo);
        if (got.demo.status === "done" || got.demo.status === "failed") return;
      }
      window.setTimeout(tick, 1000);
    };
    void tick();
  }, []);

  // A run in the address bar is shown again after a reload.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (ID.test(id)) watch(id);
  }, [watch]);

  async function run() {
    setStarting(true);
    setError("");
    try {
      const started = await post("/api/live-demo");
      if (!started.demo) {
        setError(started.error || "The live run did not start. Try again.");
        return;
      }
      setDemo(started.demo);
      watch(started.demo.id);
      if (started.status === 409) {
        setError(started.error || "A live run is already going. Showing it.");
        return;
      }
      // This request stays open until the run ends. The poll shows each step.
      void post(`/api/live-demo/${started.demo.id}/run`, { token: started.token }).then((done) => {
        if (done.demo) setDemo(done.demo);
        else if (done.status !== 409) setError(done.error || "The run ended without a result.");
      }).catch(() => setError("The connection dropped. This page keeps checking; a run that stopped is marked Stopped within a few minutes."));
    } catch {
      setError("The live run did not start. Check the connection and try again.");
    } finally {
      setStarting(false);
    }
  }

  const busy = starting || demo?.status === "ready" || demo?.status === "running";
  const verified = demo?.status === "done" ? demo.steps.find((s) => s.key === "verify")?.record : undefined;
  const portalKey = demo ? demo.steps.map((s) => s.status).join() : "";

  return (
    <main className="mx-auto w-full max-w-[76rem] px-4 py-6 sm:px-6 sm:py-10 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
        <div className="space-y-2 min-w-0">
          <p className="text-sm font-semibold uppercase tracking-[0.08em] text-ink-3">Vendor Exit · live run</p>
          <h1 className="text-[1.75rem] sm:text-[2.5rem] leading-tight font-medium text-ink">Cancel a subscription, live</h1>
          <p className="max-w-[44rem] text-[1rem] text-ink-2">
            Each run starts the agent in a new Smol machine, opens a new test subscription, cancels it with a Notte
            browser, then reads the vendor&apos;s own record. Test portal only. No money moves.
          </p>
        </div>
        <button
          type="button"
          className="agent-button agent-button-primary min-h-[52px] px-6 text-[1.0625rem]"
          disabled={busy}
          onClick={() => void run()}
        >
          {starting ? "Starting…" : busy ? "Running…" : demo ? "Run it again" : "Run live demo"}
        </button>
      </header>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-blocked-line bg-blocked-wash p-3 text-[0.9375rem] text-blocked">
          <p className="min-w-0 break-words">{error}</p>
          <button type="button" className="agent-button text-sm shrink-0" onClick={openBackup}>
            Play recorded Notte run
          </button>
        </div>
      )}

      {!demo && (
        <p className="text-ink-3">
          Press <strong className="text-ink">Run live demo</strong>. A run takes a minute or two. Keep this page open
          while it runs.{" "}
          <a className="underline" href="/">Walkthrough with sample data</a> ·{" "}
          <a className="underline" href="/agent">Your own agent</a>
        </p>
      )}

      {demo && (
        <>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Run steps">
            {demo.steps.map((step, i) => (
              <li key={step.key} className={`rounded-sm border p-4 ${tone[step.status]}`} aria-current={step.status === "running" ? "step" : undefined}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{i + 1}. {step.title}</span>
                  <span className="text-xs font-semibold uppercase tracking-[0.06em]">{label[step.status]}</span>
                </div>
                <p className="mt-2 text-[0.9375rem] text-ink-2 break-words">{step.text}</p>
              </li>
            ))}
          </ol>

          {verified && (
            <p role="status" className="rounded-sm border border-verified-line bg-verified-wash p-4 text-[1.0625rem] text-verified">
              <strong>Verified.</strong> Hatchwork&apos;s record for {verified.account} says {verified.status}, confirmation{" "}
              <span className="font-mono">{verified.confirmation}</span>, the same number the browser read on the page.
            </p>
          )}
          {demo.status === "failed" && (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-blocked-line bg-blocked-wash p-4 text-blocked">
              <p className="min-w-0">
                <strong>Not verified.</strong> The run stopped at the step marked Stopped. Nothing after it ran.
              </p>
              <button type="button" className="agent-button text-sm shrink-0" onClick={openBackup}>
                Play recorded Notte run
              </button>
            </div>
          )}

          {demo.trace && (
            <p className="text-sm text-ink-3" role="status">
              {demo.trace.state === "recorded"
                ? <>Sent to TraceRoot as trace <span className="font-mono text-ink-2">{demo.trace.traceId}</span>.</>
                : demo.trace.state === "off" ? "TraceRoot is not set up on this site, so this run was not traced."
                  : "TraceRoot did not accept this run's trace."}
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-sm bg-obsidian p-4 space-y-3 min-w-0" aria-label="Notte browser">
              <h2 className="text-sm font-semibold uppercase tracking-[0.08em] text-on-obsidian-2">Notte browser</h2>
              {demo.browser?.status === "watching" && demo.status === "running" && <LiveFrame id={demo.id} />}
              {demo.browser?.status === "closed" && demo.browser.hasSession && <ReplayPlayer id={demo.id} />}
              {(!demo.browser || demo.browser.status === "pending" || demo.browser.status === "starting") && (
                <p className="text-sm text-on-obsidian-2">
                  {demo.browser?.status === "starting" ? "Starting the browser…" : demo.status === "failed" ? "The browser did not open." : "The browser opens after the agent's run in the Smol machine passes."}
                </p>
              )}
            </section>
            <section className="rounded-sm border border-hairline bg-sheet p-4 space-y-3 min-w-0" aria-label="Vendor portal">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold uppercase tracking-[0.08em] text-ink-3">Vendor portal{demo.account ? ` · ${demo.account}` : ""}</h2>
                {demo.account && (
                  <a className="text-sm underline text-ink-2" href={`/hatchwork/account/retainer?acct=${demo.account}`} target="_blank" rel="noreferrer">Open the record</a>
                )}
              </div>
              {!demo.account && (
                <p className="text-sm text-ink-3">The test subscription opens after the Smol machine passes, right before the browser.</p>
              )}
              {demo.account && <iframe
                key={portalKey}
                title={`Hatchwork retainer page for ${demo.account}`}
                className="pointer-events-none h-[22rem] w-full rounded-sm border border-hairline bg-white"
                sandbox=""
                tabIndex={-1}
                src={`/hatchwork/account/retainer?acct=${demo.account}`}
              />}
              <p className="text-sm text-ink-3">This frame reloads the vendor&apos;s page after every step. It shows the record, not the agent&apos;s report.</p>
            </section>
          </div>
        </>
      )}

      <div ref={backupRef}>
        <RecordedRunFallback
          runs={ALL_RECORDED_RUNS}
          initialRunId="hatchwork"
          heading="Recorded Notte backup"
          description="Real Notte browser recordings saved as backup if live execution is unavailable on stage."
          buttonLabel="Watch recorded Notte cancellation"
          hideButtonLabel="Hide recording"
          open={showBackup}
          onOpenChange={setShowBackup}
        />
      </div>
    </main>
  );
}
