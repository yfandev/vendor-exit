import { useEffect, useState } from "react";
import {
  ApiError, getBrowserFrame, getBrowserReplay,
  type BrowserAction, type BrowserReplay, type BrowserStep,
} from "./api";

const stepLabels: Record<BrowserAction, string> = {
  pay: "Payment",
  cancel: "Cancellation",
  dispute: "Dispute",
};

function LiveFrames({ runId, step }: { runId: string; step: BrowserAction }) {
  const [frame, setFrame] = useState("");
  const [waiting, setWaiting] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    let currentUrl = "";

    async function poll() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
        const blob = await getBrowserFrame(runId, step, signal);
        if (controller.signal.aborted) return;
        const nextUrl = URL.createObjectURL(blob);
        if (currentUrl) URL.revokeObjectURL(currentUrl);
        currentUrl = nextUrl;
        setFrame(nextUrl);
        setWaiting(false);
      } catch (err) {
        if (controller.signal.aborted) return;
        setWaiting(true);
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          if (currentUrl) URL.revokeObjectURL(currentUrl);
          currentUrl = "";
          setFrame("");
          return;
        }
      }
      timer = window.setTimeout(poll, 1000);
    }

    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [runId, step]);

  return (
    <div className="mt-3">
      <p className="text-sm text-on-obsidian-2" role="status">
        {waiting ? frame ? "Showing the last available frame." : "Waiting for the first browser frame." : "Live browser frames"}
      </p>
      {frame && (
        <img
          className="mt-2 max-h-[32rem] w-full rounded-sm border border-obsidian-line bg-obsidian object-contain"
          src={frame}
          alt={`Live browser frame for ${stepLabels[step]}`}
        />
      )}
    </div>
  );
}

type Playback = BrowserReplay | { state: "loading" | "error" };

function ReplayPlayer({ runId, step }: { runId: string; step: BrowserAction }) {
  const [replay, setReplay] = useState<Playback>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
    void getBrowserReplay(runId, step, signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        if (response.state === "ready") {
          const url = new URL(response.url, window.location.origin);
          if (url.username || url.password || (url.protocol !== "https:" && url.origin !== window.location.origin)) {
            setReplay({ state: "error" });
            return;
          }
        }
        setReplay(response);
      })
      .catch(() => {
        if (!controller.signal.aborted) setReplay({ state: "error" });
      });
    return () => controller.abort();
  }, [runId, step, attempt]);

  if (replay.state === "ready") {
    return (
      <video
        aria-label={`${stepLabels[step]} replay`}
        className="mt-3 max-h-[32rem] w-full rounded-sm border border-obsidian-line bg-obsidian"
        controls
        playsInline
        preload="metadata"
        src={replay.url}
        onError={() => setReplay({ state: "error" })}
      />
    );
  }

  const canRetry = replay.state === "processing" || replay.state === "error";
  const message = replay.state === "loading" ? "Loading replay…"
    : replay.state === "processing" ? "Notte is preparing this replay."
      : replay.state === "unavailable" ? "No replay is available for this step."
        : "Could not load this replay.";
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <p className="text-sm text-on-obsidian-2" role="status">{message}</p>
      {canRetry && (
        <button
          type="button"
          className="agent-button text-sm"
          onClick={() => {
            setReplay({ state: "loading" });
            setAttempt((value) => value + 1);
          }}
        >
          {replay.state === "processing" ? "Check again" : "Retry replay"}
        </button>
      )}
    </div>
  );
}

export function BrowserActivity({ runId, steps, livePaused }: {
  runId: string;
  steps: BrowserStep[];
  livePaused: boolean;
}) {
  const [replayStep, setReplayStep] = useState<BrowserAction>();
  const active = steps.find((step) => step.status !== "closed");
  const recordings = steps.filter((step) => step.status === "closed" && step.hasSession);

  return (
    <section
      aria-label="Notte browser"
      className="mb-5 overflow-hidden rounded-sm border border-obsidian-line bg-obsidian p-4 text-on-obsidian sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-serif text-xl">Notte browser</h3>
        {active && <p className="text-sm font-semibold">{stepLabels[active.step]}</p>}
      </div>
      {active && livePaused && (
        <p className="mt-3 text-sm text-on-obsidian-2">Live browser frames paused.</p>
      )}
      {!livePaused && active?.status === "watching" && active.hasSession && (
        <LiveFrames key={active.step} runId={runId} step={active.step} />
      )}
      {!livePaused && active && (active.status === "starting" || !active.hasSession) && (
        <p className="mt-3 text-sm text-on-obsidian-2" role="status">Waiting for the browser session…</p>
      )}
      {!active && !recordings.length && (
        <p className="mt-3 text-sm text-on-obsidian-2">No browser session was recorded for this run.</p>
      )}
      {recordings.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {recordings.map(({ step }) => (
            <button
              key={step}
              type="button"
              className="agent-button text-sm aria-pressed:border-on-obsidian-2 aria-pressed:bg-sunk"
              aria-pressed={step === replayStep}
              onClick={() => setReplayStep((selected) => selected === step ? undefined : step)}
            >
              Replay {stepLabels[step].toLowerCase()}
            </button>
          ))}
        </div>
      )}
      {replayStep && recordings.some(({ step }) => step === replayStep) && (
        <ReplayPlayer key={replayStep} runId={runId} step={replayStep} />
      )}
    </section>
  );
}
