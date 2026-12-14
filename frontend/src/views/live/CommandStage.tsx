import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatMoney } from "../../lib/format";
import { useApp } from "../../state/context";

export function CommandStage() {
  const { state, availability, demoCommand, stopsData, startRun } = useApp();
  const isDemo = state.source === "mirror" || !availability[state.source].available;
  const [command, setCommand] = useState(demoCommand);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setCommand(demoCommand);
  }, [demoCommand]);

  useLayoutEffect(() => {
    if (isDemo) return;
    const resize = () => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = "auto";
      const borders = el.offsetHeight - el.clientHeight;
      el.style.height = `${el.scrollHeight + borders}px`;
    };
    resize();
    void document.fonts.ready.then(resize);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [command, isDemo]);

  const activeStopsCount =
    stopsData?.stops.filter((s) => s.status === "active").length ?? 9;
  const rulesCount = stopsData?.rules.length ?? 13;
  const frozenAt = stopsData?.freeze.frozenAt;
  const personalLimit = formatMoney(stopsData?.policy.personalLimit ?? { amount: "300.00", currency: "USD" });
  const companyLimit = formatMoney(stopsData?.policy.companyLimit ?? { amount: "1000.00", currency: "USD" });

  const submit = async (requestedCommand?: string) => {
    if (submitting || requestedCommand === "") return;
    setSubmitting(true);
    setError(null);
    try {
      await startRun(requestedCommand);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start the run. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const runError = error && (
    <p role="alert" className="text-[0.9375rem] text-blocked break-words">
      {error}
    </p>
  );

  if (isDemo) {
    return (
      <div className="h-full flex items-center justify-center py-4 lg:py-0">
        <section aria-labelledby="sign-in-heading" className="w-full max-w-[46rem] space-y-6 sm:space-y-8">
          <div className="space-y-3">
            <h1 id="sign-in-heading" className="lang text-[2rem] sm:text-[3rem] leading-tight font-medium text-ink">
              Your own exit agent
            </h1>
            <p className="text-[1rem] sm:text-[1.125rem] text-ink-2">
              Your agent keeps its own safety stops and run history.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="/live"
                className="inline-flex items-center min-h-[48px] rounded-[2px] bg-ink px-6 py-2.5 text-[1rem] font-semibold text-white hover:bg-ink-2"
              >
                Run live demo
              </a>
              <a
                href="/agent"
                className="inline-flex items-center min-h-[48px] rounded-[2px] border border-rule px-5 py-2.5 text-[1rem] font-medium text-ink hover:bg-sunk"
              >
                Sign in to your agent
              </a>
            </div>
            <p className="text-[0.9375rem] text-ink-3">
              The live demo cancels a test subscription in a real browser and checks the vendor&apos;s record.
            </p>
          </div>

          <div className="space-y-2 border-t border-hairline pt-5">
            <h2 className="text-[1rem] font-semibold text-ink">Walkthrough with sample data</h2>
            <p className="text-[0.9375rem] text-ink-2">
              See a bank details check and payment approval during a vendor exit with sample data.
            </p>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submit()}
              className="inline-flex items-center min-h-[44px] rounded-[2px] border border-rule px-4 py-2 text-[0.9375rem] font-medium text-ink cursor-pointer hover:bg-sunk disabled:opacity-40"
            >
              {submitting ? "Starting demo…" : "Run Hatchwork demo"}
            </button>
            {runError}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="h-full flex items-center justify-center py-4 lg:py-0">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(command.trim());
        }}
        className="w-full max-w-[46rem] space-y-5 sm:space-y-6"
      >
        <p className="text-[1rem] text-ink-2">Text the agent one sentence.</p>

        <div>
          <textarea
            ref={textareaRef}
            rows={1}
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit(command.trim());
              }
            }}
            aria-label="Command to the agent"
            className="lang w-full bg-transparent text-[1.5rem] sm:text-[2.25rem] md:text-[3rem] leading-[1.15] tracking-[-0.01em] font-medium text-ink border-b-2 border-ink pb-2.5 sm:pb-3 resize-none overflow-hidden focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <span className="text-[0.875rem] sm:text-[0.9375rem] text-ink-3">
            Press Enter to send it from this console
          </span>
          <button
            type="submit"
            disabled={!command.trim() || submitting}
            className="bg-ink text-white px-6 py-2.5 min-h-[44px] rounded-[2px] text-[0.9375rem] font-medium cursor-pointer hover:bg-ink-2 disabled:opacity-40 transition-colors duration-120"
          >
            {submitting ? "Sending…" : "Send"}
          </button>
        </div>
        {runError}

        <div className="pt-8 border-t border-hairline text-[0.9375rem] text-ink-2 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span>
              <span className="num">{rulesCount}</span> standing rules
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <span className="num">{activeStopsCount}</span> safety stops
            </span>
            {frozenAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="num font-medium text-ink">FROZEN 15:30 PT</span>
              </>
            )}
          </div>
          <div className="text-ink-3">
            Asks Kai above <span className="num">{personalLimit}</span> personal or{" "}
            <span className="num">{companyLimit}</span> company
          </div>
        </div>
      </form>
    </div>
  );
}
