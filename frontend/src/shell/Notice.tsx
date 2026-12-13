import { X } from "lucide-react";
import { useApp } from "../state/context";

export function Notice() {
  const { notice, clearNotice } = useApp();
  if (!notice) return null;

  return (
    <div
      role="status"
      className="notice-bar bg-sheet border-b border-rule px-3 sm:px-6 py-1.5 flex items-center justify-between gap-2 text-[0.875rem] text-ink"
    >
      <span className="min-w-0">{notice}</span>
      <button
        type="button"
        onClick={clearNotice}
        aria-label="Dismiss notice"
        className="text-ink-3 hover:text-ink cursor-pointer min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 flex items-center justify-center shrink-0"
      >
        <X size={14} strokeWidth={2} />
      </button>
    </div>
  );
}
