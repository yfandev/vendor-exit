import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatMoney } from "../../lib/format";
import { useApp } from "../../state/context";

export function CommandStage() {
  const { demoCommand, stopsData, startRun } = useApp();
  const [command, setCommand] = useState(demoCommand);
  const [submitting, setSubmitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setCommand(demoCommand);
  }, [demoCommand]);

  useLayoutEffect(() => {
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
  }, [command]);

  const activeStopsCount =
    stopsData?.stops.filter((s) => s.status === "active").length ?? 9;
  const rulesCount = stopsData?.rules.length ?? 13;
  const frozenAt = stopsData?.freeze.frozenAt;
  const personalLimit = formatMoney(stopsData?.policy.personalLimit ?? { amount: "300.00", currency: "USD" });
  const companyLimit = formatMoney(stopsData?.policy.companyLimit ?? { amount: "1000.00", currency: "USD" });

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!command.trim() || submitting) return;
    setSubmitting(true);
    try {
      await startRun(command.trim());
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="h-full flex items-center justify-center py-4 lg:py-0">
      <form
        onSubmit={(e) => void submit(e)}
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
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit();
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
            Send
          </button>
        </div>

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
