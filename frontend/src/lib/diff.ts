export interface DiffRun {
  text: string;
  kind: "same" | "removed" | "added";
}

export interface AlignedDiff {
  left: DiffRun[];
  right: DiffRun[];
  explanation: string;
  maxChars: number;
}

function lcsOps(a: string, b: string): { ch: string; side: "both" | "left" | "right" }[] {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops: { ch: string; side: "both" | "left" | "right" }[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      ops.push({ ch: a[i], side: "both" });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ ch: a[i], side: "left" });
      i += 1;
    } else {
      ops.push({ ch: b[j], side: "right" });
      j += 1;
    }
  }
  while (i < m) ops.push({ ch: a[i++], side: "left" });
  while (j < n) ops.push({ ch: b[j++], side: "right" });
  return ops;
}

function mergeRuns(chars: { ch: string; kind: DiffRun["kind"] }[]): DiffRun[] {
  const out: DiffRun[] = [];
  for (const item of chars) {
    const prev = out[out.length - 1];
    if (prev && prev.kind === item.kind) {
      prev.text += item.ch;
    } else {
      out.push({ text: item.ch, kind: item.kind });
    }
  }
  return out;
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (__, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

export function domainOf(address: string): string {
  const at = address.lastIndexOf("@");
  return at >= 0 ? address.slice(at + 1).trim().toLowerCase() : address.trim().toLowerCase();
}

export function explainDomainOrAccountDiff(
  onFileSender: string,
  proposedSender: string,
  mode: "domain" | "account" = "domain",
): string {
  if (mode === "account") {
    return "Same sender. The bank account is what changed.";
  }
  const d1 = domainOf(onFileSender);
  const d2 = domainOf(proposedSender);
  if (onFileSender.toLowerCase() === proposedSender.toLowerCase()) {
    return "Same sender. The bank account is what changed.";
  }
  if (d1 === d2) {
    return "Same domain, different mailbox.";
  }
  if (d1.length === d2.length) {
    const dist = editDistance(d1, d2);
    if (dist === 1) return "One character is different.";
    if (dist === 2) return "Two characters are different.";
  }
  return "The revised invoice came from a different domain.";
}

export function alignGlyphDiff(
  leftText: string,
  rightText: string,
  explanation: string,
): AlignedDiff {
  const ops = lcsOps(leftText, rightText);
  const leftChars: { ch: string; kind: DiffRun["kind"] }[] = [];
  const rightChars: { ch: string; kind: DiffRun["kind"] }[] = [];
  for (const op of ops) {
    if (op.side === "both") {
      leftChars.push({ ch: op.ch, kind: "same" });
      rightChars.push({ ch: op.ch, kind: "same" });
    } else if (op.side === "left") {
      leftChars.push({ ch: op.ch, kind: "removed" });
    } else {
      rightChars.push({ ch: op.ch, kind: "added" });
    }
  }
  return {
    left: mergeRuns(leftChars),
    right: mergeRuns(rightChars),
    explanation,
    maxChars: Math.max(leftText.length, rightText.length),
  };
}
