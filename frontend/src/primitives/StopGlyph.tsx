const OCTAGON = "7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86";

export function StopGlyph({
  kind,
  size = "1em",
  title,
}: {
  kind: "starting" | "learned" | "blocked";
  size?: string;
  title?: string;
}) {
  const solid = kind === "blocked";
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      role={title ? "img" : "presentation"}
      aria-label={title}
      fill={solid ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <polygon points={OCTAGON} />
      {kind === "learned" && <path d="M12 8.5v7M8.5 12h7" />}
      {kind === "blocked" && <path d="M9 9l6 6M15 9l-6 6" stroke="#ffffff" />}
    </svg>
  );
}
