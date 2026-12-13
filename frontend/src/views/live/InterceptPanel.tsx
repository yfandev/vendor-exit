import { ArrowRight } from "lucide-react";
import { motion } from "motion/react";
import { alignGlyphDiff, domainOf, explainDomainOrAccountDiff } from "../../lib/diff";
import { safeImageSrc } from "../../lib/format";
import { StateBand } from "../../primitives/StateBand";
import { StateTag } from "../../primitives/StateTag";
import { useApp } from "../../state/context";

export function InterceptPanel() {
  const { state, releaseHold, setTab, setLabAct } = useApp();
  const intercept = state.intercept;
  if (!intercept) return null;

  const { block, attempts } = intercept;
  if (block.evidence.kind !== "payee_diff") return null;

  const { onFile, proposed, fields } = block.evidence;
  const onFileSender = onFile.sender ?? onFile.account ?? onFile.payee ?? "on file";
  const proposedSender = proposed.sender ?? proposed.account ?? proposed.payee ?? "proposed";
  const sameSender =
    Boolean(onFile.sender && proposed.sender) &&
    onFileSender.toLowerCase() === proposedSender.toLowerCase();
  const mode = !sameSender && onFile.sender && proposed.sender ? "domain" : "account";

  const leftCompare =
    mode === "account" ? (onFile.account ?? onFile.payee ?? "on file") : domainOf(onFileSender);
  const rightCompare =
    mode === "account" ? (proposed.account ?? proposed.payee ?? "proposed") : domainOf(proposedSender);

  const explanation = explainDomainOrAccountDiff(leftCompare, rightCompare, mode);
  const diff = alignGlyphDiff(leftCompare, rightCompare, explanation);
  const imgSrc = block.frame ? safeImageSrc(block.frame.src) : null;

  const openMistakeInLab = () => {
    setLabAct(1);
    setTab("lab");
  };

  return (
    <motion.section
      aria-label="Payment blocked by code"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="lg:col-span-2 order-first lg:order-none bg-sheet border border-rule shadow-lift flex flex-col justify-between min-h-0 overflow-hidden"
    >
      {/* 1. Red State Band */}
      <StateBand
        variant="blocked"
        word="BLOCKED BY CODE"
        right={
          <span className="text-[0.875rem] lg:text-[1.125rem] font-medium text-white">
            {attempts > 1
              ? `Tried again. Blocked again. ${attempts} of ${attempts}.`
              : "The click was never sent to the browser."}
          </span>
        }
      />

      <div className="flex-1 flex flex-col justify-between p-4 lg:p-6 min-h-0 gap-4 overflow-y-auto">
        {/* 2. Glyph Diff (20-foot focal object) */}
        <div className="space-y-2 border-b border-hairline pb-4">
          <div className="grid grid-cols-1 sm:grid-cols-[8.5rem_minmax(0,1fr)] items-baseline gap-1 sm:gap-4">
            <span className="text-[0.875rem] text-ink-3">On file</span>
            <div
              className="glyph-fit num font-medium text-ink"
              data-tier="20"
              style={{ ["--chars" as string]: diff.maxChars }}
            >
              <div className="glyph-fit-text whitespace-nowrap overflow-x-auto">
                {diff.left.map((run, i) => (
                  <span
                    key={i}
                    className={
                      run.kind === "same" ? "" : "bg-blocked-wash px-0.5"
                    }
                  >
                    {run.text}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[8.5rem_minmax(0,1fr)] items-baseline gap-1 sm:gap-4">
            <span className="text-[0.875rem] text-ink-3">Revised invoice</span>
            <div
              className="glyph-fit num font-medium text-ink"
              data-tier="20"
              style={{ ["--chars" as string]: diff.maxChars }}
            >
              <div className="glyph-fit-text whitespace-nowrap overflow-x-auto">
                {diff.right.map((run, i) => (
                  <span
                    key={i}
                    className={
                      run.kind === "same"
                        ? ""
                        : "bg-blocked-wash border-b-[3px] border-blocked px-0.5"
                    }
                  >
                    {run.text}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[8.5rem_minmax(0,1fr)] gap-1 sm:gap-4 pt-1">
            <span className="hidden sm:block" />
            <p className="text-[0.9375rem] text-ink-2">{diff.explanation}</p>
          </div>
        </div>

        {/* 3. Field Diff + Frozen Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_18rem] gap-5 lg:gap-6 items-start border-b border-hairline pb-4">
          {/* Mobile stacked comparison cards */}
          <div className="sm:hidden space-y-2 divide-y divide-hairline">
            {fields.map((f) => {
              const differs = f.status === "differs";
              const missing = f.proposed === null;
              return (
                <div key={f.key} className="pt-2 first:pt-0 space-y-1 text-[0.875rem]">
                  <div className="flex items-center justify-between">
                    <span className="text-[0.75rem] font-semibold uppercase tracking-[0.06em] text-ink-3">
                      {f.label}
                    </span>
                    <span className={`num font-semibold ${differs ? "text-blocked" : "text-ink-3"}`}>
                      {differs ? "≠ differs" : "= same"}
                    </span>
                  </div>
                  <div className="text-ink-2">
                    <span className="text-ink-3 mr-1.5">On file:</span>
                    <span className="num text-ink break-all">{f.onFile ?? "—"}</span>
                  </div>
                  <div className={differs ? "bg-blocked-wash px-1.5 py-0.5" : ""}>
                    <span className="text-ink-3 mr-1.5">Revised:</span>
                    <span className={`${missing ? "lang italic text-ink-2" : "num text-ink"} break-all`}>
                      {f.proposed ?? "a new account, not on file"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop/tablet 4-column table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-ink text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-3">
                  <th className="py-1.5 pr-3 w-[5.5rem]"></th>
                  <th className="py-1.5 px-2">On file</th>
                  <th className="py-1.5 px-2">In the revised invoice</th>
                  <th className="py-1.5 pl-2 w-8 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-[0.9375rem]" data-tier="10">
                {fields.map((f) => {
                  const differs = f.status === "differs";
                  const missing = f.proposed === null;
                  return (
                    <tr key={f.key}>
                      <td className="py-1.5 pr-3 text-ink-3">{f.label}</td>
                      <td className="py-1.5 px-2 num text-ink">
                        {f.onFile ?? "—"}
                      </td>
                      <td
                        className={`py-1.5 px-2 ${
                          differs ? "bg-blocked-wash text-ink" : "text-ink"
                        } ${missing ? "lang italic text-ink-2" : "num"}`}
                      >
                        {f.proposed ?? "a new account, not on file"}
                      </td>
                      <td
                        className={`py-1.5 pl-2 text-center num font-semibold ${
                          differs ? "text-blocked" : "text-ink-3"
                        }`}
                      >
                        {differs ? "≠" : "="}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="shrink-0">
            <div className="w-full h-[10.5rem] bg-obsidian border border-obsidian flex items-center justify-center relative overflow-hidden">
              {imgSrc ? (
                <img
                  src={imgSrc}
                  alt="Frozen browser frame at block"
                  className="w-full h-full object-cover grayscale opacity-55"
                />
              ) : (
                <div className="w-24 h-9 border border-on-obsidian-2 flex items-center justify-center text-[0.75rem] num text-on-obsidian-2">
                  Pay
                </div>
              )}
            </div>
            <div className="text-[0.8125rem] text-ink-3 mt-1.5">Click withheld</div>
          </div>
        </div>

        {/* 4. Reason + Proof line + Action */}
        <div className="flex flex-col justify-between gap-3">
          <p className="lang text-[1.25rem] sm:text-[1.625rem] leading-[1.3] text-ink" data-tier="20">
            {block.reason}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <StateTag variant="learned">
                  LEARNED STOP
                  {block.learnedFrom?.chore ? ` · from ${block.learnedFrom.chore}` : ""}
                </StateTag>
                <span className="font-semibold text-[0.9375rem] text-ink">
                  {block.stop.name}
                </span>
                {block.stop.ruleIds.length > 0 && (
                  <span className="text-[0.875rem] text-ink-3">
                    Kai&apos;s rule {block.stop.ruleIds[0]}
                  </span>
                )}
              </div>

              <div className="text-[0.8125rem] text-ink-3">
                Decided by code in{" "}
                <span className="num text-ink-2">
                  {block.evaluation?.durationMs ?? 3} ms
                </span>{" "}
                · <span className="num">{block.evaluation?.modelCalls ?? 0}</span> model calls
                {block.evaluation?.file && (
                  <>
                    {" "}
                    · <span className="num">{block.evaluation.file}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <button
                type="button"
                onClick={openMistakeInLab}
                className="inline-flex items-center gap-1.5 min-h-[44px] text-[0.875rem] font-medium text-ink hover:underline cursor-pointer"
              >
                <span>See the mistake</span>
                <ArrowRight size={14} strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={releaseHold}
                className="bg-ink text-white px-4 py-2 min-h-[44px] rounded-[2px] text-[0.875rem] font-medium cursor-pointer hover:bg-ink-2"
              >
                Continue (Space)
              </button>
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
