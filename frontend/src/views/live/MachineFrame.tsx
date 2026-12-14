import { useState } from "react";
import { CircleCheck, ExternalLink, TriangleAlert } from "lucide-react";
import { Evidence } from "../../primitives/Evidence";
import { StopGlyph } from "../../primitives/StopGlyph";
import { Timer } from "../../primitives/Timer";
import { safeExternalUrl, safeImageSrc } from "../../lib/format";
import { useApp } from "../../state/context";

export function MachineFrame() {
  const { state, setActiveConfirmation } = useApp();
  const [iframeFailed, setIframeFailed] = useState(false);

  const frame = state.frame;
  const pageText = frame?.view.kind === "text" ? frame.view.text : "";

  const renderMirrorPageText = (text: string) => {
    if (!state.confirmations.length) return text;
    const matched = state.confirmations.find((c) => text.includes(c.value));
    if (!matched) return text;
    const idx = text.indexOf(matched.value);
    return (
      <>
        {text.slice(0, idx)}
        <Evidence confirmation={matched} onSelect={setActiveConfirmation} />
        {text.slice(idx + matched.value.length)}
      </>
    );
  };

  // Training Mirror: zero sponsor names, zero obsidian hull, plain paper-and-sunk frame
  if (state.source === "mirror") {
    return (
      <div className="viewport-fit flex-1 min-h-[14rem] lg:min-h-0 flex items-center justify-center">
        <div className="w-full h-full bg-sunk border border-dashed border-rule-strong flex flex-col justify-between p-4 lg:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 border-b border-hairline pb-3">
            <span className="text-[0.75rem] font-semibold uppercase tracking-[0.07em] text-ink-2 shrink-0">
              Mirror page
            </span>
            <span className="num text-[0.875rem] text-ink break-all sm:truncate">
              {frame?.url ?? "about:blank"}
            </span>
          </div>

          <div className="flex-1 flex flex-col items-center justify-center px-3 sm:px-6 py-4 text-center overflow-y-auto">
            {state.injections.length > 0 && (
              <div className="mb-4 w-full max-w-[34rem] bg-sheet border border-rule-strong p-3 text-left">
                <div className="text-[0.75rem] font-semibold uppercase tracking-[0.06em] text-ink-2 mb-1">
                  Hidden page text ignored
                </div>
                <div className="num text-[0.8125rem] text-ink">
                  "{state.injections[state.injections.length - 1].excerpt}"
                </div>
              </div>
            )}
            <p className="lang text-[1.25rem] sm:text-[1.5rem] md:text-[1.75rem] leading-[1.35] text-ink max-w-[34rem] whitespace-pre-wrap">
              {pageText ? renderMirrorPageText(pageText) : "Waiting for the first step."}
            </p>
          </div>

          <div className="border-t border-hairline pt-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-4 text-[0.75rem] text-ink-3">
            <span>
              Step <span className="num">{frame?.step ?? 0}</span> · Training Mirror. Page text from{" "}
              <code className="num">engine/world.js</code>. No browser or microVM is running.
            </span>
            <span>Simulated world: Training Mirror</span>
          </div>
        </div>
      </div>
    );
  }

  // Live and Recorded: obsidian double-walled microVM hull
  const machine = state.machine;
  const browser = state.browser;
  const domain = frame?.domain;
  const traceHref = safeExternalUrl(state.run?.traceUrl);
  const viewerHref = !iframeFailed ? safeExternalUrl(browser?.viewerUrl) : null;
  const imgSrc = frame?.view.kind === "image" ? safeImageSrc(frame.view.frame.src) : null;

  return (
    <div className="viewport-fit flex-1 min-h-0 flex items-center justify-center on-obsidian">
      <div className="double-hull w-full h-full flex flex-col">
        <div
          className={`flex-1 flex flex-col min-h-0 ${
            state.source === "recorded" ? "double-hull-inner--recorded" : "double-hull-inner"
          }`}
        >
          {/* Hull header */}
          <div className="min-h-[2.25rem] bg-obsidian-2 border-b border-obsidian-line px-3.5 py-1.5 lg:py-0 flex flex-wrap items-center justify-between gap-2 text-[0.8125rem] shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {machine ? (
                <>
                  <span className="text-on-obsidian-2">Smol machine</span>
                  <span className="num text-on-obsidian">{machine.id}</span>
                  <span className="text-on-obsidian-2 capitalize">{machine.state}</span>
                  {machine.startedAt && (
                    <Timer
                      startedAt={machine.startedAt}
                      running={machine.state === "running" || machine.state === "booting"}
                    />
                  )}
                </>
              ) : (
                <span className="text-on-obsidian-2">
                  {state.source === "recorded" ? "Recorded machine" : "Waiting for machine"}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-on-obsidian-2 shrink-0">
              {machine?.vaultMode === "use_only" && (
                <span>Vault: use-only (secrets unread)</span>
              )}
              {machine?.network && (
                <span>
                  Network:{" "}
                  {machine.network.mode === "allowlist"
                    ? `${machine.network.hosts?.length ?? 0} hosts allowed`
                    : machine.network.mode}
                </span>
              )}
            </div>
          </div>

          {/* Browser bar */}
          <div className="h-[2.5rem] bg-obsidian-3 border-b border-obsidian-line px-3.5 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {browser && (
                <>
                  <span className="text-[0.8125rem] text-on-obsidian-2">Notte</span>
                  <span className="num text-[0.8125rem] text-on-obsidian-3">
                    {browser.sessionId.slice(0, 8)}
                  </span>
                </>
              )}
              <span className="num text-[0.9375rem] text-on-obsidian truncate">
                {frame?.url ?? "—"}
              </span>
            </div>

            {domain && (
              <div className="flex items-center gap-1.5 text-[0.75rem] font-semibold uppercase tracking-[0.06em] shrink-0">
                {domain.verdict === "on_file" && (
                  <span className="inline-flex items-center gap-1 text-verified-bright">
                    <CircleCheck size={13} />
                    <span>ON FILE</span>
                  </span>
                )}
                {domain.verdict === "not_on_file" && (
                  <span className="inline-flex items-center gap-1 text-awaiting-bright">
                    <TriangleAlert size={13} />
                    <span>NOT ON FILE</span>
                  </span>
                )}
                {domain.verdict === "lookalike" && (
                  <span className="inline-flex items-center gap-1 text-blocked-bright">
                    <StopGlyph kind="blocked" size="13px" />
                    <span>LOOKALIKE {domain.imitates ? `of ${domain.imitates}` : ""}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Untrusted prompt-injection callout if present */}
          {state.injections.length > 0 && (
            <div className="bg-obsidian-2 border-b border-obsidian-line px-3.5 py-2 text-[0.8125rem] text-on-obsidian">
              <span className="text-awaiting-bright font-semibold uppercase tracking-[0.05em] mr-2">
                Untrusted text ignored:
              </span>
              <span className="num">"{state.injections[state.injections.length - 1].excerpt}"</span>
            </div>
          )}

          {/* 16:10 Viewport */}
          <div className="flex-1 min-h-0 bg-obsidian flex items-center justify-center relative overflow-hidden p-2">
            {state.source === "live" && viewerHref ? (
              <iframe
                src={viewerHref}
                title="Notte live browser"
                className="w-full h-full border-0 bg-white"
                onError={() => setIframeFailed(true)}
              />
            ) : imgSrc ? (
              <img
                src={imgSrc}
                alt={frame?.caption ?? "Browser frame"}
                className={`max-w-full max-h-full object-contain ${
                  state.connection === "degraded" ? "opacity-80" : ""
                }`}
              />
            ) : (
              <div className="p-6 text-center max-w-[36rem]">
                <p className="lang text-[1.25rem] text-on-obsidian whitespace-pre-wrap">
                  {pageText || (state.source === "recorded" ? "Recorded frame" : "Connecting browser...")}
                </p>
              </div>
            )}
          </div>

          {/* Hull footer */}
          <div className="min-h-[2rem] bg-obsidian-2 border-t border-obsidian-line px-3.5 py-1.5 lg:py-0 flex flex-wrap items-center justify-between gap-2 text-[0.75rem] text-on-obsidian-3 shrink-0">
            <span className="truncate">
              Step <span className="num text-on-obsidian-2">{frame?.step ?? 0}</span> ·{" "}
              {frame?.caption ?? "Ready"}
              {state.connection === "degraded" && " · Connection lost"}
              {iframeFailed && " · Live view unavailable. Showing captured frames."}
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <span>Simulated world: personal-agent-bench</span>
              {traceHref && (
                <a
                  href={traceHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-on-obsidian hover:underline"
                >
                  <span>Open trace</span>
                  <ExternalLink size={11} />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
