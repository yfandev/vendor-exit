import React from "react";
import { CircleCheck, Hourglass, Lock } from "lucide-react";
import { StopGlyph } from "./StopGlyph";

export type TagVariant = "verified" | "blocked" | "awaiting" | "learned" | "frozen" | "starting";

export function StateTag({
  variant,
  children,
}: {
  variant: TagVariant;
  children: React.ReactNode;
}) {
  const cls =
    variant === "verified"
      ? "bg-verified-wash text-verified border-verified-line"
      : variant === "blocked"
        ? "bg-blocked-wash text-blocked border-blocked-line"
        : variant === "awaiting"
          ? "bg-awaiting-wash text-ink border-awaiting-edge"
          : variant === "learned"
            ? "bg-learned-wash text-learned border-learned-line"
            : variant === "frozen"
              ? "bg-sheet hatch text-ink border-ink"
              : "bg-sunk text-ink border-rule";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 text-[0.75rem] font-semibold uppercase tracking-[0.06em] leading-tight max-w-full whitespace-normal sm:whitespace-nowrap ${cls}`}
    >
      {variant === "verified" && <CircleCheck size={13} strokeWidth={2} className="shrink-0" />}
      {variant === "blocked" && (
        <span className="shrink-0">
          <StopGlyph kind="blocked" size="13px" />
        </span>
      )}
      {variant === "awaiting" && <Hourglass size={13} strokeWidth={2} className="shrink-0" />}
      {variant === "learned" && (
        <span className="shrink-0">
          <StopGlyph kind="learned" size="13px" />
        </span>
      )}
      {variant === "frozen" && <Lock size={12} strokeWidth={2} className="shrink-0" />}
      {variant === "starting" && (
        <span className="shrink-0">
          <StopGlyph kind="starting" size="13px" />
        </span>
      )}
      <span className="break-words">{children}</span>
    </span>
  );
}
