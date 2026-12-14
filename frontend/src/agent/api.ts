export type Account = { login: string; name: string };

export type Session = {
  user: Account | null;
  providers: { github: boolean };
};

export type Stop = { id: string; sentence: string };
export type Agent = {
  number: number;
  stops: (Stop & { starting: boolean })[];
};

export type RunStatus = "waiting" | "running" | "done" | "declined" | "stopped";
export type BrowserAction = "pay" | "cancel" | "dispute";
export type BrowserStep = {
  step: BrowserAction;
  status: "starting" | "watching" | "closed";
  hasSession: boolean;
};
export type BrowserReplay =
  | { state: "processing" | "unavailable" }
  | { state: "ready"; url: string };
export type RunEvent = {
  kind: "step" | "blocked" | "done" | "owner" | "ask" | "report";
  text: string;
  reason?: string;
  sentence?: string;
  pageText?: string;
  confirmation?: string;
};
export type Run = {
  id: string;
  text: string;
  vendor: string;
  status: RunStatus;
  amount: number;
  createdAt: string;
  lastProgressAt?: string;
  events: RunEvent[];
  browserSteps?: BrowserStep[];
};

export type Stops = { agent: Agent; proposals: Stop[] };
export type Workspace = Stops & { runs: Run[]; vendors: { cursor: boolean } };

export type Decision = "approve" | "decline";
export type DecisionResult = {
  run: Run;
  decided: "approved" | "declined" | "stopped";
  trusted?: boolean;
  failed?: string[];
  reason?: string;
};

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: "same-origin", ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok || body === null) {
    throw new ApiError(body?.error || "Vendor Exit could not load this request. Try again.", response.status);
  }
  return body as T;
}

function post<T>(path: string, body: object, keepalive = false): Promise<T> {
  return request<T>(path, {
    method: "POST",
    keepalive,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const getSession = (signal: AbortSignal) => request<Session>("/auth/session", { signal });
export const getWorkspace = (signal?: AbortSignal) => request<Workspace>("/api/agent", { signal });
const runPath = (id: string) => `/api/runs/${encodeURIComponent(id)}`;
export const getRun = (id: string, signal: AbortSignal) => request<{ run: Run }>(runPath(id), { signal });
export const deleteOldRuns = (before: string) => post<{ deleted: number; runs: Run[] }>("/api/runs/cleanup", { before });
export const startExit = (text: string) => post<{ run: Run }>("/api/exit", { text });
export const decideRun = (id: string, decision: Decision) =>
  post<DecisionResult>(`${runPath(id)}/decision`, { decision }, true);
export const keepStop = (id: string) => post<Stops>("/api/stops", { id });
export const setCursorAllowed = (enabled: boolean) =>
  post<{ enabled: boolean }>("/api/vendors/cursor", { enabled });

export async function getBrowserFrame(id: string, step: BrowserAction, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(`${runPath(id)}/browser/${step}/frame`, { credentials: "same-origin", signal });
  if (!response.ok || response.headers.get("Content-Type")?.split(";")[0] !== "image/jpeg") {
    throw new ApiError("Could not load the browser frame.", response.status);
  }
  return response.blob();
}

export const getBrowserReplay = (id: string, step: BrowserAction, signal: AbortSignal) =>
  request<BrowserReplay>(`${runPath(id)}/browser/${step}/replay`, { signal });
