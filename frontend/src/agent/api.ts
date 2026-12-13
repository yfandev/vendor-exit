export type Account = { login: string; name: string };

export type Session = {
  user: Account | null;
  providers: { github: boolean; google: boolean };
};

export type Stop = { id: string; sentence: string };
export type Agent = {
  number: number;
  stops: (Stop & { starting: boolean })[];
};

export type RunStatus = "waiting" | "done" | "declined" | "stopped";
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
  events: RunEvent[];
};

export type Stops = { agent: Agent; proposals: Stop[] };
export type Workspace = Stops & { runs: Run[] };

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

function post<T>(path: string, body: object): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const getSession = (signal: AbortSignal) => request<Session>("/auth/session", { signal });
export const getWorkspace = (signal?: AbortSignal) => request<Workspace>("/api/agent", { signal });
export const startExit = (text: string) => post<{ run: Run }>("/api/exit", { text });
export const decideRun = (id: string, decision: Decision) =>
  post<DecisionResult>(`/api/runs/${encodeURIComponent(id)}/decision`, { decision });
export const keepStop = (id: string) => post<Stops>("/api/stops", { id });
