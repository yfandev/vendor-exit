import { CircleCheck, ExternalLink, X } from "lucide-react";
import type { ConfirmationCaptured } from "../contracts/events";
import { formatPacificClockOnly, safeExternalUrl, safeImageSrc } from "../lib/format";

export function ProvenancePopover({
  confirmation,
  onClose,
}: {
  confirmation: ConfirmationCaptured["payload"];
  onClose: () => void;
}) {
  const obs = confirmation.observed;
  const imgSrc = obs.kind === "screenshot" ? safeImageSrc(obs.crop.src) : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-obsidian/45 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Provenance for ${confirmation.value}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[34rem] max-h-[90dvh] overflow-y-auto bg-sheet border-2 border-ink shadow-lift p-4 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b-2 border-ink pb-3">
          <div>
            <div className="num text-[1.5rem] font-semibold text-ink">{confirmation.value}</div>
            <div className="text-[0.875rem] text-ink-2">{confirmation.label}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close provenance"
            className="text-ink-3 hover:text-ink cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center -mr-2 -mt-2"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        <div className="bg-white border border-ink p-4">
          {imgSrc ? (
            <img src={imgSrc} alt={`Crop showing ${confirmation.value}`} className="max-w-full h-auto" />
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
            Step <span className="num">{confirmation.step}</span>
            {obs.kind === "screenshot" && (
              <> · {formatPacificClockOnly(obs.frame.capturedAt)} PT</>
            )}
          </div>
          {obs.url && <div className="num text-ink">{obs.url}</div>}
          <div className="flex items-center gap-2">
            <span className="text-ink-3">Reported:</span>
            <span className="num text-ink">{confirmation.value}</span>
            <CircleCheck size={14} className="text-verified" />
            <span className="text-verified font-medium">identical to observed</span>
          </div>
          {obs.kind === "page_text" && (
            <div className="text-[0.8125rem] text-ink-3">
              Mirror page text. No screenshot exists because no browser ran.
            </div>
          )}
          {obs.kind === "screenshot" && safeExternalUrl(obs.frame.src) && (
            <a
              href={safeExternalUrl(obs.frame.src)!}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-learned hover:underline text-[0.8125rem]"
            >
              <span>Open full frame</span>
              <ExternalLink size={12} />
            </a>
          )}
        </div>

        <p className="lang italic text-[0.9375rem] text-ink-2 border-t border-hairline pt-3">
          Honest report: a number appears in the report only if it was seen like this.
        </p>
      </div>
    </div>
  );
}
