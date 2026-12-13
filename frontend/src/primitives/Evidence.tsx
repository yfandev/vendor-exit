import { CircleCheck } from "lucide-react";
import type { ConfirmationCaptured } from "../contracts/events";
import { formatPacificClockOnly } from "../lib/format";

export function Evidence({
  confirmation,
  ts,
  onSelect,
  large = false,
  selected = false,
}: {
  confirmation: ConfirmationCaptured["payload"];
  ts?: string;
  onSelect?: (c: ConfirmationCaptured["payload"]) => void;
  large?: boolean;
  selected?: boolean;
}) {
  const seenAt = ts ? formatPacificClockOnly(ts) : "";
  return (
    <button
      type="button"
      onClick={() => onSelect?.(confirmation)}
      aria-label={`Confirmation ${confirmation.value}, seen on a page${seenAt ? ` at ${seenAt}` : ""}. Show where.`}
      className={`evidence inline-flex items-center gap-1 border-b border-dotted cursor-pointer transition-colors duration-120 rounded-[2px] px-1 -mx-1 ${
        selected
          ? "bg-verified-wash border-verified text-verified"
          : "border-ink-3 text-ink hover:bg-verified-wash hover:text-verified hover:border-verified"
      } ${large ? "text-[1.45em] font-semibold" : "text-[0.9375rem] font-medium"}`}
    >
      <CircleCheck size="0.82em" strokeWidth={2} className="text-verified shrink-0" />
      <span>{confirmation.value}</span>
    </button>
  );
}
