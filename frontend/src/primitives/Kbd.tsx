import React from "react";

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="num inline-flex items-center justify-center min-w-[1.5rem] h-[1.4rem] px-1.5 rounded-[2px] border border-rule-strong bg-sheet text-[0.75rem] text-ink">
      {children}
    </kbd>
  );
}
