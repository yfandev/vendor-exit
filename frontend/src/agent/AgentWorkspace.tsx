import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { formatPacificDateTime } from "../lib/format";
import { RECORDED_RUNS } from "../data/recordedRuns";
import { RecordedRunFallback } from "../primitives/RecordedRunFallback";
import { StateTag } from "../primitives/StateTag";
import { RunPanel, RunStatusTag } from "./RunPanel";
import { RunCleanup } from "./RunCleanup";
import { CursorBilling } from "./CursorBilling";
import {
  ApiError, decideRun, deleteOldRuns, getRun, getWorkspace, keepStop, setCursorAllowed, startExit,
  type Decision, type DecisionResult, type Run, type Workspace,
} from "./api";

type Action = { kind: "decision"; runId: string } | { kind: "start" | "stop" | "refresh" | "vendor" | "cleanup" };

const PROGRESS_IDLE_MS = 5 * 60 * 1000;

function needsDecisionUpdate(run: Run | undefined) {
  return run?.status === "waiting" || run?.status === "running";
}

function preferredRun(runs: Run[]) {
  return (runs.find((run) => run.status === "running") ?? runs.find((run) => run.status === "waiting") ?? runs[0])?.id;
}

export function AgentWorkspace({
  initial,
  onSessionExpired,
}: {
  initial: Workspace;
  onSessionExpired: () => void;
}) {
  const [workspace, setWorkspace] = useState(initial);
  const [command, setCommand] = useState("End our contract with Hatchwork and pay what we owe.");
  const [selectedId, setSelectedId] = useState(() => preferredRun(initial.runs));
  const [results, setResults] = useState<Record<string, DecisionResult>>({});
  const [pending, setPending] = useState<Action | null>(null);
  const [error, setError] = useState("");
  const [decisionNeedsRefresh, setDecisionNeedsRefresh] = useState(false);
  const [pausedRunId, setPausedRunId] = useState<string>();
  const mutation = useRef(false);
  const runHeading = useRef<HTMLHeadingElement>(null);
  const { agent, proposals, runs } = workspace;
  const selected = runs.find((run) => run.id === selectedId);
  const cursorAllowed = workspace.vendors?.cursor === true;
  const submittingDecision = pending?.kind === "decision" ? runs.find((run) => run.id === pending.runId) : undefined;
  const progressRunId = needsDecisionUpdate(submittingDecision)
    ? submittingDecision?.id
    : selected?.status === "running" ? selected.id : runs.find((run) => run.status === "running")?.id;
  const observedRunId = progressRunId === pausedRunId ? undefined : progressRunId;

  useEffect(() => {
    if (!observedRunId) return;
    const id = observedRunId;
    const controller = new AbortController();
    let timer: number | undefined;

    async function poll() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
        const { run } = await getRun(id, signal);
        if (controller.signal.aborted || run.id !== id) return;
        setWorkspace((current) => ({
          ...current,
          runs: current.runs.map((previous) => {
            if (previous.id !== id || !needsDecisionUpdate(previous)) return previous;
            if (previous.status === "running" && run.status === "waiting") return previous;
            return run;
          }),
        }));
        if (!needsDecisionUpdate(run)) return;
        if (run.status === "running" && run.lastProgressAt &&
            Date.now() - Date.parse(run.lastProgressAt) > PROGRESS_IDLE_MS) {
          setPausedRunId(id);
          return;
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          onSessionExpired();
          return;
        }
        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) return;
      }
      timer = window.setTimeout(poll, 1000);
    }

    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [observedRunId, onSessionExpired]);

  async function submit<T>(action: Action, work: () => Promise<T>) {
    if (mutation.current) return;
    mutation.current = true;
    setPending(action);
    setError("");
    try {
      return await work();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
      } else if (action.kind === "cleanup") {
        throw err;
      } else {
        const unknownDecision = action.kind === "decision" &&
          (!(err instanceof ApiError) || err.status === 409 || err.status >= 500);
        setDecisionNeedsRefresh((current) => current || unknownDecision);
        if (unknownDecision) {
          setError("Refresh the run status before trying another decision.");
        } else if (action.kind === "vendor") {
          setError("Could not save the Cursor allowlist. Check your connection and try again.");
        } else {
          setError(err instanceof Error ? err.message : "The request failed. Try again.");
        }
      }
    } finally {
      mutation.current = false;
      setPending(null);
    }
  }

  function showRun(id: string) {
    setSelectedId(id);
    runHeading.current?.focus();
  }

  function handleStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!command.trim()) return;
    void submit({ kind: "start" }, async () => {
      const { run } = await startExit(command.trim());
      setWorkspace((current) => ({ ...current, runs: [run, ...current.runs].slice(0, 20) }));
      showRun(run.id);
    });
  }

  function handleDecision(decision: Decision) {
    if (!selected || selected.status !== "waiting" || decisionNeedsRefresh) return;
    const id = selected.id;
    void submit({ kind: "decision", runId: id }, async () => {
      const result = await decideRun(id, decision);
      setResults((current) => ({ ...current, [id]: result }));
      setWorkspace((current) => ({
        ...current,
        runs: current.runs.map((run) => run.id === id ? result.run : run),
      }));
    });
  }

  function handleKeep(id: string) {
    void submit({ kind: "stop" }, async () => {
      const stops = await keepStop(id);
      setWorkspace((current) => ({ ...current, ...stops }));
    });
  }

  function toggleCursor() {
    void submit({ kind: "vendor" }, async () => {
      const { enabled } = await setCursorAllowed(!cursorAllowed);
      setWorkspace((current) => ({ ...current, vendors: { ...current.vendors, cursor: enabled } }));
    });
  }

  function refresh() {
    void submit({ kind: "refresh" }, async () => {
      const saved = await getWorkspace();
      setWorkspace(saved);
      setDecisionNeedsRefresh(false);
      setPausedRunId(undefined);
      setSelectedId((id) => saved.runs.some((run) => run.id === id) ? id : saved.runs[0]?.id);
    });
  }

  function cleanup(before: string) {
    return submit({ kind: "cleanup" }, async () => {
      const saved = await deleteOldRuns(before);
      const remaining = new Set(saved.runs.map((run) => run.id));
      setWorkspace((current) => {
        const previous = new Map(current.runs.map((run) => [run.id, run]));
        return { ...current, runs: saved.runs.map((run) => {
          const observed = previous.get(run.id);
          if (observed && needsDecisionUpdate(run) && (!needsDecisionUpdate(observed)
            || (observed.lastProgressAt ?? "") > (run.lastProgressAt ?? ""))) return observed;
          return run;
        }) };
      });
      setSelectedId((id) => id && remaining.has(id) ? id : preferredRun(saved.runs));
      setResults((current) => Object.fromEntries(Object.entries(current).filter(([id]) => remaining.has(id))));
      setDecisionNeedsRefresh(false);
      return saved.deleted;
    });
  }

  return (
    <main className="mx-auto max-w-[82rem] px-4 pt-8 pb-14 sm:px-8 sm:pt-12">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-5">
        <h1 className="font-serif text-4xl sm:text-5xl">Agent #{agent.number}</h1>
        <nav aria-label="Agent sections" className="flex flex-wrap gap-x-5 text-sm font-semibold">
          <a className="inline-flex min-h-11 items-center underline underline-offset-4" href="#run-history">Run history</a>
          <a className="inline-flex min-h-11 items-center underline underline-offset-4" href="#safety-stops">Safety stops</a>
        </nav>
      </div>

      {error && (
        <div className="mt-5 flex flex-wrap items-center gap-3 border-l-2 border-blocked bg-blocked-wash p-3">
          <p role="alert" className="grow wrap-anywhere">{error}</p>
          {decisionNeedsRefresh && (
            <button type="button" className="agent-button" disabled={pending !== null} onClick={refresh}>
              Refresh run status
            </button>
          )}
        </div>
      )}

      <div className="grid min-w-0 gap-8 pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.52fr)] lg:gap-10">
        <div className="min-w-0">
          <section id="vendor-allowlist" aria-labelledby="vendor-heading" className="mb-6 border border-rule bg-sheet p-4 sm:p-6">
            <h2 id="vendor-heading" className="font-serif text-2xl">Vendor allowlist</h2>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
              <div>
                <h3 className="font-semibold">Cursor (Grok)</h3>
                <p className="mt-1 text-sm text-ink-2" role="status">
                  {pending?.kind === "vendor" ? "Saving…" : cursorAllowed ? "Allowed" : "Disallowed"}
                </p>
              </div>
              <button type="button" className="agent-button" disabled={pending !== null} onClick={toggleCursor}>
                {cursorAllowed ? "Disallow Cursor" : "Allow Cursor"}
              </button>
            </div>
            <p className="mt-2 text-sm text-ink-2">Allow Cursor to let your agent review Cursor-billed Pro Plus subscriptions. You approve any billing change separately.</p>
          </section>
          {cursorAllowed && <CursorBilling />}
          <section aria-labelledby="start-heading" className="border border-rule bg-sheet p-4 sm:p-6">
            <h2 id="start-heading" className="font-serif text-2xl">Hatchwork demo</h2>
            <p id="exit-scope" className="mt-1 text-sm text-ink-2">Try the exit workflow with the sample Hatchwork vendor.</p>
            <form onSubmit={handleStart} className="mt-4">
              <label htmlFor="exit-text" className="sr-only">Hatchwork exit command</label>
              <textarea
                id="exit-text"
                className="block w-full resize-y rounded-[2px] border border-rule-strong bg-white p-3"
                aria-describedby="exit-scope"
                rows={3}
                maxLength={400}
                value={command}
                onChange={(event) => setCommand(event.target.value)}
              />
              <button className="agent-button agent-button-primary mt-3" type="submit" disabled={pending !== null || !command.trim()}>
                {pending?.kind === "start" ? "Starting exit…" : "Start the exit"}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </form>
            <RecordedRunFallback
              runs={[RECORDED_RUNS.hatchwork]}
              heading="Recorded Notte cancellation"
              description="Backup Notte recording of cancelling the live Hatchwork retainer portal."
              buttonLabel="Watch recorded Notte cancellation"
              hideButtonLabel="Hide recording"
              compact
            />
          </section>

          <RunPanel
            run={selected}
            result={selected ? results[selected.id] : undefined}
            busy={pending !== null || decisionNeedsRefresh}
            deciding={pending?.kind === "decision" && pending.runId === selectedId}
            onDecision={handleDecision}
            headingRef={runHeading}
            progressPaused={Boolean(selected && selected.id === pausedRunId)}
            onRefresh={refresh}
          />
        </div>

        <aside className="min-w-0 space-y-8 lg:border-l lg:border-hairline lg:pl-8" aria-label="Run history and safety stops">
          <section id="run-history" aria-labelledby="history-heading">
            <h2 className="font-serif text-2xl" id="history-heading">Run history</h2>
            <RunCleanup busy={pending !== null} deleting={pending?.kind === "cleanup"} onDelete={cleanup} />
            {!runs.length ? (
              <p className="mt-3 border-t border-hairline pt-3 text-ink-3">No runs yet.</p>
            ) : (
              <ul className="mt-3 border-t border-hairline">
                {runs.map((run) => (
                  <li key={run.id} className="border-b border-hairline">
                    <button
                      type="button"
                      className="block w-full cursor-pointer px-2 py-3 text-left hover:bg-sheet aria-pressed:bg-sunk"
                      aria-pressed={run.id === selectedId}
                      onClick={() => showRun(run.id)}
                    >
                      <span className="block wrap-anywhere font-semibold">{run.text}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-2">
                        <RunStatusTag status={run.status} />
                        <time dateTime={run.createdAt} className="num text-xs text-ink-3">
                          {formatPacificDateTime(run.createdAt)}
                        </time>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section id="safety-stops" aria-labelledby="stops-heading">
            <h2 className="font-serif text-2xl" id="stops-heading">Safety stops <span className="num ml-1 text-base text-ink-3">{agent.stops.length}</span></h2>
            <ul className="mt-3 border-t border-hairline">
              {agent.stops.map((stop) => (
                <li key={stop.id} className="border-b border-hairline py-3">
                  <p className="mb-1 font-semibold">{stop.id.replaceAll("_", " ")}</p>
                  <p className="text-sm text-ink-2">{stop.sentence}</p>
                  {!stop.starting && <span className="mt-2 inline-block"><StateTag variant="learned">Kept</StateTag></span>}
                </li>
              ))}
            </ul>
            {proposals.length > 0 && (
              <details className="mt-3">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold">Stops you can keep</summary>
                <ul className="border-t border-hairline">
                  {proposals.map((stop) => (
                    <li key={stop.id} className="border-b border-hairline py-3">
                      <p className="mb-1 font-semibold">{stop.id.replaceAll("_", " ")}</p>
                      <p className="text-sm text-ink-2">{stop.sentence}</p>
                      <button type="button" className="agent-button mt-2 text-sm" disabled={pending !== null} onClick={() => handleKeep(stop.id)}>
                        Keep this stop
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
