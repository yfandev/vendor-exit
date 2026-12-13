import { X } from "lucide-react";
import { Kbd } from "../primitives/Kbd";
import { useApp } from "../state/context";
import { PRESENTER_KEYMAP } from "./keymap";

export function KeySheet() {
  const { keySheetOpen, setKeySheetOpen } = useApp();
  if (!keySheetOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-obsidian/50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Presenter keyboard shortcuts"
      onClick={() => setKeySheetOpen(false)}
    >
      <div
        className="w-full max-w-[38rem] max-h-[90dvh] overflow-y-auto bg-sheet border-2 border-ink shadow-lift p-4 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b-2 border-ink mb-4">
          <h2 className="text-[1.25rem] font-semibold text-ink">Presenter keys</h2>
          <button
            type="button"
            onClick={() => setKeySheetOpen(false)}
            className="text-ink-3 hover:text-ink cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center -mr-2"
            aria-label="Close keyboard shortcuts"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        <div className="divide-y divide-hairline">
          {PRESENTER_KEYMAP.map((entry) => (
            <div key={entry.keys} className="py-2 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Kbd>{entry.keys}</Kbd>
                <span className="text-[0.9375rem] text-ink">{entry.label}</span>
              </div>
              <span className="text-[0.8125rem] text-ink-3">{entry.scope}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
