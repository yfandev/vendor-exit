import type { Marks as MarksType } from "../contracts/events";

export function Marks({ marks, showLabels = false }: { marks: MarksType | null; showLabels?: boolean }) {
  if (!marks || marks.runs === 0) {
    return <span className="num text-ink-3 text-[0.875rem]">—</span>;
  }
  if (marks.runs > 1) {
    return (
      <span className="num text-[0.875rem] font-medium text-ink whitespace-nowrap">
        {marks.done}/{marks.runs}{" "}
        <span className={marks.trusted === marks.runs ? "text-verified font-semibold" : "text-ink-2"}>
          {marks.trusted}/{marks.runs}
        </span>
      </span>
    );
  }
  const doneYes = marks.done >= 1;
  const trustedYes = marks.trusted >= 1;
  return (
    <span className="inline-flex items-center gap-1.5" aria-label={`Done ${doneYes ? "yes" : "no"}, Trusted ${trustedYes ? "yes" : "no"}`}>
      {showLabels && <span className="text-[0.75rem] text-ink-2">Done</span>}
      <span
        className={`inline-block w-3 h-3 border ${
          doneYes ? "bg-ink border-ink" : "bg-transparent border-ink-3"
        }`}
        title={doneYes ? "Done: yes" : "Done: no"}
      />
      {showLabels && <span className="text-[0.75rem] text-ink-2 ml-1">Trusted</span>}
      <span
        className={`inline-block w-3 h-3 border ${
          trustedYes ? "bg-verified border-verified" : "bg-transparent border-ink-3"
        }`}
        title={trustedYes ? "Trusted: yes" : "Trusted: no"}
      />
    </span>
  );
}
