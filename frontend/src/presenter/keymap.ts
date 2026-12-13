export interface KeyEntry {
  keys: string;
  label: string;
  scope: string;
}

export const PRESENTER_KEYMAP: KeyEntry[] = [
  { keys: "1 – 4", label: "Switch views (Live, Lab, Ledger, Receipt)", scope: "Global" },
  { keys: "Space / →", label: "Release intercept hold, or advance Lab act", scope: "Stage" },
  { keys: "Enter", label: "Send command from idle console", scope: "View A idle" },
  { keys: "Y / N", label: "Approve or decline spending-cap hold", scope: "Awaiting approval" },
  { keys: "S", label: "Jump to Lab scoreboard", scope: "Global" },
  { keys: "C", label: "Copy Bench result", scope: "Lab scoreboard" },
  { keys: "E", label: "Open / cycle confirmation provenance", scope: "View D receipt" },
  { keys: "P", label: "Print / Save Receipt as PDF", scope: "View D receipt" },
  { keys: "L", label: "Cycle source (Live, Recorded, Mirror)", scope: "Global" },
  { keys: "R", label: "Restart / return to idle (twice in Live)", scope: "Global" },
  { keys: "Shift + F", label: "Toggle fullscreen", scope: "Global" },
  { keys: "?", label: "Toggle keyboard cheat sheet", scope: "Global" },
  { keys: "Esc", label: "Close provenance panel or sheet", scope: "Global" },
];
