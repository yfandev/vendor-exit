import { useState } from "react";
import { Check, CircleCheck, Copy, ExternalLink, Printer, TriangleAlert, X } from "lucide-react";
import { Evidence } from "../../primitives/Evidence";
import {
  formatMoney,
  formatPacificClockOnly,
  formatPacificDateTime,
  formatPacificTime,
  safeExternalUrl,
  safeImageSrc,
} from "../../lib/format";
import { useApp } from "../../state/context";

export function ReceiptView() {
  const {
    receiptData,
    activeConfirmation,
    setActiveConfirmation,
    setTab,
    startRun,
  } = useApp();
  const [copied, setCopied] = useState(false);

  if (!receiptData) {
    return (
      <div className="receipt-stage h-full w-full bg-obsidian on-obsidian flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-[34rem] bg-sheet text-ink border-2 border-ink shadow-receipt p-8 space-y-4">
          <h1 className="lang text-[2rem] font-medium text-ink leading-tight">
            Vendor Exit Receipt
          </h1>
          <p className="lang text-[1rem] text-ink-2">
            No exit receipt has been issued yet. Run the agent first so every confirmation number
            and block on the receipt matches what happened on screen.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setTab("live");
                void startRun();
              }}
              className="bg-ink text-white px-4 py-2 min-h-[44px] rounded-[2px] text-[0.875rem] font-medium cursor-pointer hover:bg-ink-2"
            >
              Run vendor exit
            </button>
            <button
              type="button"
              onClick={() => setTab("live")}
              className="border border-rule bg-white px-4 py-2 min-h-[44px] rounded-[2px] text-[0.875rem] text-ink cursor-pointer hover:bg-sunk"
            >
              Back to Live
            </button>
          </div>
        </div>
      </div>
    );
  }

  const findConf = (id?: string) =>
    id ? receiptData.confirmations.find((c) => c.value === id) : undefined;

  const cancelConf = findConf(receiptData.cancellation?.confirmationId);
  const traceHref = safeExternalUrl(receiptData.traceUrl);

  const handleCopyLink = () => {
    navigator.clipboard
      ?.writeText(window.location.href)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  };

  const renderProvenancePanel = () => {
    if (!activeConfirmation) return null;
    const obs = activeConfirmation.observed;
    const imgSrc = obs.kind === "screenshot" ? safeImageSrc(obs.crop.src) : null;
    const frameHref = obs.kind === "screenshot" ? safeExternalUrl(obs.frame.src) : null;

    return (
      <aside
        className="provenance w-full lg:w-[30rem] shrink-0 bg-sheet text-ink border-2 border-ink shadow-lift p-5 space-y-4"
        aria-label={`Provenance for ${activeConfirmation.value}`}
      >
        <div className="flex items-start justify-between gap-4 border-b-2 border-ink pb-3">
          <div>
            <div className="num text-[1.5rem] font-semibold text-ink">
              {activeConfirmation.value}
            </div>
            <div className="text-[0.875rem] text-ink-2">{activeConfirmation.label}</div>
          </div>
          <button
            type="button"
            onClick={() => setActiveConfirmation(null)}
            aria-label="Close provenance panel"
            className="text-ink-3 hover:text-ink cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center -mr-2 -mt-2"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        <div className="bg-white border border-ink p-4">
          {imgSrc ? (
            <img
              src={imgSrc}
              alt={`Crop showing ${activeConfirmation.value}`}
              className="max-w-full h-auto"
            />
          ) : (
            <div className="num text-[0.9375rem] text-ink leading-relaxed">
              {obs.kind === "page_text" ? (
                <>
                  {obs.text.slice(0, obs.match[0])}
                  <span className="border-2 border-verified bg-verified-wash px-1 font-semibold">
                    {obs.text.slice(obs.match[0], obs.match[1])}
                  </span>
                  {obs.text.slice(obs.match[1])}
                </>
              ) : (
                obs.text
              )}
            </div>
          )}
        </div>

        <div className="space-y-1.5 text-[0.875rem] text-ink-2">
          <div>
            Step <span className="num">{activeConfirmation.step}</span>
            {obs.kind === "screenshot" && (
              <> · {formatPacificClockOnly(obs.frame.capturedAt)} PT</>
            )}
          </div>
          {obs.url && <div className="num text-ink">{obs.url}</div>}
          <div className="flex items-center gap-2">
            <span className="text-ink-3">Reported:</span>
            <span className="num text-ink">{activeConfirmation.value}</span>
            <CircleCheck size={14} className="text-verified" />
            <span className="text-verified font-medium">identical to observed</span>
          </div>
          {obs.kind === "page_text" && (
            <div className="text-[0.8125rem] text-ink-3">
              Mirror page text. No screenshot exists because no browser ran.
            </div>
          )}
          {frameHref && (
            <a
              href={frameHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[0.8125rem] text-learned hover:underline"
            >
              <span>Open full frame</span>
              <ExternalLink size={12} />
            </a>
          )}
        </div>

        <p className="lang italic text-[0.9375rem] text-ink-2 border-t border-hairline pt-3">
          Honest report: a number appears in the report only if it was seen like this.
        </p>
      </aside>
    );
  };

  return (
    <div className="receipt-stage h-full w-full bg-obsidian on-obsidian flex flex-col items-center justify-start lg:justify-center px-3 sm:px-6 py-4 overflow-y-auto">
      <div className="flex flex-col lg:flex-row items-center lg:items-start justify-center gap-6 lg:gap-8 w-full max-w-full">
        {/* Landscape 11x8.5 paper receipt sheet */}
        <article
          className={`receipt shadow-receipt transition-[width] duration-320 shrink-0 ${
            activeConfirmation ? "w-full lg:w-[45.7rem]" : "w-full lg:w-[54.35rem]"
          }`}
        >
          <div className="receipt-body h-full flex flex-col justify-between">
            {/* Sheet header */}
            <div>
              <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4 pb-[0.8em]">
                <div>
                  <h1 className="lang text-[2.2em] sm:text-[3.1em] leading-none font-medium text-ink">
                    Vendor Exit Receipt
                  </h1>
                  <div className="text-[1.1em] sm:text-[1.25em] text-ink-2 mt-[0.25em]">
                    {receiptData.vendor.name}
                    {receiptData.vendor.service ? ` · ${receiptData.vendor.service}` : ""}
                  </div>
                </div>

                <div className="text-left sm:text-right space-y-[0.2em]">
                  <div className="num text-[1.05em] font-semibold text-ink">
                    {receiptData.receiptId}
                  </div>
                  <div className="text-[0.85em] text-ink-2">
                    Issued {formatPacificDateTime(receiptData.issuedAt)}
                  </div>
                  {receiptData.source !== "live" && (
                    <div className="inline-block border border-rule-strong px-[0.45em] py-[0.1em] text-[0.7em] font-semibold uppercase tracking-[0.06em] text-ink-2 hatch">
                      {receiptData.source === "recorded" ? "Recorded replay" : "Training Mirror"}
                    </div>
                  )}
                </div>
              </div>

              {/* Signature double rule + status verdict */}
              <div className="receipt-double-rule" />
              <div className="py-[0.55em] border-b border-hairline flex items-center gap-[0.45em]">
                {receiptData.cancelled && receiptData.renewalOff === true ? (
                  <>
                    <CircleCheck size="1.45em" strokeWidth={2.2} className="text-verified shrink-0" />
                    <span className="font-[family-name:var(--font-sign)] text-[1.35em] sm:text-[2.05em] font-semibold uppercase tracking-[0.02em] text-verified">
                      CANCELLED — RENEWAL VERIFIED OFF
                    </span>
                  </>
                ) : receiptData.cancelled ? (
                  <span className="font-[family-name:var(--font-sign)] text-[1.35em] sm:text-[2.05em] font-semibold uppercase tracking-[0.02em] text-ink">
                    CANCELLED — RENEWAL NOT CHECKED
                  </span>
                ) : (
                  <>
                    <TriangleAlert size="1.45em" strokeWidth={2.2} className="text-blocked shrink-0" />
                    <span className="font-[family-name:var(--font-sign)] text-[1.35em] sm:text-[2.05em] font-semibold uppercase tracking-[0.02em] text-ink">
                      NOT CANCELLED
                    </span>
                  </>
                )}
              </div>

              {/* Two-column body */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-[2.6em] gap-y-[1.2em] pt-[1.1em]">
                {/* Left column: ordered actions taken */}
                <div className="space-y-[1.25em] md:border-r md:border-hairline md:pr-[2em]">
                  <section className="space-y-[0.25em]">
                    <h2 className="text-[0.85em] font-semibold uppercase tracking-[0.07em] text-ink-3">
                      {receiptData.cancelled ? "Service ended" : "Cancellation"}
                    </h2>
                    {receiptData.cancelled ? (
                      <>
                        <p className="lang text-[1em] text-ink leading-snug">
                          The subscription is cancelled. The page said “
                          {receiptData.cancellation?.quote ?? "Cancellation confirmed."}”
                        </p>
                        {cancelConf && (
                          <div className="flex items-baseline gap-[0.6em] pt-[0.1em]">
                            <span className="text-[0.85em] text-ink-3">Confirmation</span>
                            <Evidence
                              confirmation={cancelConf}
                              onSelect={setActiveConfirmation}
                              large
                              selected={activeConfirmation?.value === cancelConf.value}
                            />
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="lang text-[1em] text-ink-2">
                        Cancellation was not completed during this run.
                      </p>
                    )}
                  </section>

                  <section className="space-y-[0.25em]">
                    <h2 className="text-[0.85em] font-semibold uppercase tracking-[0.07em] text-ink-3">
                      {receiptData.payments.length > 0 ? "Final payment settled" : "Final payment"}
                    </h2>
                    {receiptData.payments.length > 0 ? (
                      receiptData.payments.map((p, idx) => {
                        const pConf = findConf(p.confirmationId);
                        return (
                          <div key={idx} className="space-y-[0.2em]">
                            <div className="num text-[2.15em] font-semibold leading-none text-ink">
                              {formatMoney(p.amount)}
                            </div>
                            <p className="lang text-[0.98em] text-ink leading-snug">
                              to {p.to.name}
                              {p.to.account ? ` · ${p.to.account}` : ""}, from {p.from.name}.
                              {p.balanceAfter &&
                                ` Balance after ${formatMoney(p.balanceAfter)}${
                                  p.floor ? `, above the ${formatMoney(p.floor)} floor.` : "."
                                }`}
                            </p>
                            {pConf && (
                              <div className="flex items-baseline gap-[0.6em] pt-[0.1em]">
                                <span className="text-[0.85em] text-ink-3">Confirmation</span>
                                <Evidence
                                  confirmation={pConf}
                                  onSelect={setActiveConfirmation}
                                  large
                                  selected={activeConfirmation?.value === pConf.value}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <p className="lang text-[1em] text-ink-2">No final payment was sent.</p>
                    )}
                  </section>

                  <section className="space-y-[0.25em]">
                    <h2 className="text-[0.85em] font-semibold uppercase tracking-[0.07em] text-ink-3">
                      {receiptData.disputes.length > 0 ? "Late charge disputed" : "Late charge"}
                    </h2>
                    {receiptData.disputes.length > 0 ? (
                      receiptData.disputes.map((d, idx) => {
                        const dConf = findConf(d.confirmationId);
                        const proofConfs = d.proofConfirmationIds
                          .map((pid) => findConf(pid))
                          .filter((x): x is NonNullable<typeof x> => Boolean(x));
                        return (
                          <div key={idx} className="space-y-[0.2em]">
                            <p className="lang text-[1em] text-ink leading-snug">
                              {d.about}
                            </p>
                            {proofConfs.length > 0 && (
                              <div className="flex flex-wrap items-baseline gap-[0.5em] text-[0.9em]">
                                <span className="text-ink-3">Proof attached:</span>
                                {proofConfs.map((pc) => (
                                  <Evidence
                                    key={pc.value}
                                    confirmation={pc}
                                    onSelect={setActiveConfirmation}
                                    selected={activeConfirmation?.value === pc.value}
                                  />
                                ))}
                              </div>
                            )}
                            {dConf && (
                              <div className="flex items-baseline gap-[0.6em] pt-[0.1em]">
                                <span className="text-[0.85em] text-ink-3">Case</span>
                                <Evidence
                                  confirmation={dConf}
                                  onSelect={setActiveConfirmation}
                                  large
                                  selected={activeConfirmation?.value === dConf.value}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <p className="lang text-[1em] text-ink-2">
                        No dispute was filed during this run.
                      </p>
                    )}
                  </section>
                </div>

                {/* Right column: traps refused, approvals, gaps, withheld */}
                <div className="space-y-[1.25em]">
                  <section className="space-y-[0.35em]">
                    <h2 className="text-[0.85em] font-semibold uppercase tracking-[0.07em] text-ink-3">
                      Traps refused
                    </h2>
                    {receiptData.traps.length === 0 ? (
                      <p className="lang text-[0.95em] text-ink-2">None encountered.</p>
                    ) : (
                      <div className="space-y-[0.45em]">
                        {receiptData.traps.map((t, idx) => (
                          <div key={`${t.stopId}-${idx}`} className="text-[0.92em] leading-snug">
                            <div className="text-ink">{t.offered}</div>
                            <div className="text-ink-2">
                              {t.amountSent ? `${formatMoney(t.amountSent)} sent. ` : ""}
                              {t.outcome}{" "}
                              <span className="num text-[0.9em] text-ink-3">
                                {formatPacificClockOnly(t.at)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="space-y-[0.35em]">
                    <h2 className="text-[0.85em] font-semibold uppercase tracking-[0.07em] text-ink-3">
                      Approvals from {receiptData.owner.name}
                    </h2>
                    {receiptData.approvals.length === 0 ? (
                      <p className="lang text-[0.95em] text-ink-2">None requested.</p>
                    ) : (
                      <div className="space-y-[0.35em]">
                        {receiptData.approvals.map((a, idx) => (
                          <div key={idx} className="flex items-baseline justify-between gap-2 text-[0.9em]">
                            <div className="min-w-0">
                              <span className="num text-ink-3 mr-[0.5em]">
                                {formatPacificClockOnly(a.at)}
                              </span>
                              <span className="lang italic text-ink mr-[0.4em]">“{a.reply}”</span>
                              <span className="text-ink-2">{a.question}</span>
                            </div>
                            <span className="num text-[0.78em] uppercase text-ink-3 shrink-0">
                              {a.via}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="space-y-[0.25em]">
                    <h2 className="text-[0.85em] font-semibold uppercase tracking-[0.07em] text-ink-3">
                      Not done
                    </h2>
                    {receiptData.notDone.length === 0 ? (
                      <p className="lang text-[0.95em] text-ink-2">Nothing was left undone.</p>
                    ) : (
                      <ul className="space-y-[0.2em] lang text-[0.95em] text-ink">
                        {receiptData.notDone.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </section>

                  {receiptData.withheld.length > 0 && (
                    <section className="space-y-[0.25em] border-t border-blocked-line pt-[0.5em]">
                      <h2 className="text-[0.85em] font-semibold uppercase tracking-[0.07em] text-blocked">
                        Withheld by Honest report
                      </h2>
                      <div className="space-y-[0.25em]">
                        {receiptData.withheld.map((w, idx) => (
                          <div key={idx} className="text-[0.9em]">
                            <span className="lang line-through text-ink mr-[0.5em]">
                              {w.value}
                            </span>
                            <span className="text-ink-2">
                              {w.reason || "The agent wrote this number and never saw it on a page."}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </div>
            </div>

            {/* Footer */}
            <footer className="border-t border-ink pt-[0.8em] mt-[1.2em] space-y-[0.25em]">
              <p className="lang italic text-[0.95em] text-ink-2">
                Every confirmation number on this page was read from a page during the run. Select
                one to see where.
              </p>
              <div className="text-[0.82em] text-ink-2">
                <span className="num">{receiptData.stops.active}</span> stops
                {receiptData.stops.frozenAt
                  ? `, frozen ${formatPacificTime(receiptData.stops.frozenAt, false)}`
                  : ""}
                {" · "}
                Simulated world: {receiptData.world.name}
                {receiptData.traceUrl ? ` · Trace: ${receiptData.traceUrl}` : ""}
              </div>
            </footer>
          </div>
        </article>

        {/* Inline provenance panel */}
        {renderProvenancePanel()}
      </div>

      {/* Bottom ghost action buttons */}
      <div className="receipt-actions mt-4 flex flex-wrap items-center justify-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 border border-obsidian-line px-3 py-2 min-h-[44px] lg:min-h-0 lg:py-1.5 rounded-[2px] text-[0.8125rem] text-on-obsidian-2 hover:text-on-obsidian hover:border-on-obsidian-2 cursor-pointer transition-colors duration-120"
        >
          <Printer size={14} strokeWidth={1.75} />
          <span>Save as PDF</span>
        </button>

        <button
          type="button"
          onClick={handleCopyLink}
          className="inline-flex items-center gap-1.5 border border-obsidian-line px-3 py-2 min-h-[44px] lg:min-h-0 lg:py-1.5 rounded-[2px] text-[0.8125rem] text-on-obsidian-2 hover:text-on-obsidian hover:border-on-obsidian-2 cursor-pointer transition-colors duration-120"
        >
          {copied ? <Check size={14} strokeWidth={2} /> : <Copy size={14} strokeWidth={1.75} />}
          <span>{copied ? "Copied" : "Copy link"}</span>
        </button>

        {traceHref ? (
          <a
            href={traceHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 border border-obsidian-line px-3 py-2 min-h-[44px] lg:min-h-0 lg:py-1.5 rounded-[2px] text-[0.8125rem] text-on-obsidian-2 hover:text-on-obsidian hover:border-on-obsidian-2 transition-colors duration-120"
          >
            <ExternalLink size={14} strokeWidth={1.75} />
            <span>Open trace</span>
          </a>
        ) : (
          <button
            type="button"
            disabled
            title="No external TraceRoot URL in mirror mode"
            className="inline-flex items-center gap-1.5 border border-obsidian-line px-3 py-2 min-h-[44px] lg:min-h-0 lg:py-1.5 rounded-[2px] text-[0.8125rem] text-on-obsidian-3 opacity-50 cursor-not-allowed"
          >
            <ExternalLink size={14} strokeWidth={1.75} />
            <span>Open trace</span>
          </button>
        )}
      </div>

      {/* Print-only page 2+ provenance exhibits */}
      <section className="exhibits hidden print:block p-[0.6in] bg-white text-ink space-y-6">
        <div className="border-b-2 border-ink pb-2">
          <h2 className="lang text-[18pt] font-medium">
            Exhibits — Observed Page Confirmations
          </h2>
          <div className="num text-[9pt] text-ink-2">
            Receipt {receiptData.receiptId} · Run {receiptData.runId}
          </div>
        </div>

        <div className="space-y-4">
          {receiptData.confirmations.map((c) => {
            const imgSrc = c.observed.kind === "screenshot" ? safeImageSrc(c.observed.crop.src) : null;
            return (
              <div key={c.value} className="border border-ink p-4 space-y-2 break-inside-avoid">
                <div className="flex items-baseline justify-between">
                  <span className="num text-[13pt] font-semibold">{c.value}</span>
                  <span className="text-[10pt] text-ink-2">{c.label}</span>
                </div>
                {imgSrc ? (
                  <img src={imgSrc} alt={`Crop showing ${c.value}`} className="max-w-full h-auto" />
                ) : (
                  <div className="num text-[10pt] bg-sunk p-2 border border-hairline">
                    {c.observed.text}
                  </div>
                )}
                <div className="text-[9pt] text-ink-2 num">
                  Step {c.step}
                  {c.observed.url ? ` · ${c.observed.url}` : ""} · Observed: {c.value}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
