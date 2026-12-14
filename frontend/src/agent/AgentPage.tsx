import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { AgentWorkspace } from "./AgentWorkspace";
import { ApiError, getSession, getWorkspace, type Account, type Session, type Workspace } from "./api";

type PageState =
  | { status: "loading" }
  | { status: "signed-out"; providers: Session["providers"] }
  | { status: "ready"; account: Account; workspace: Workspace }
  | { status: "error"; message: string };

export function AgentPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const reload = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function initialize() {
      try {
        const session = await getSession(controller.signal);
        if (controller.signal.aborted) return;
        if (!session.user) {
          setState({ status: "signed-out", providers: session.providers });
          return;
        }
        try {
          const workspace = await getWorkspace(controller.signal);
          if (!controller.signal.aborted) {
            setState({ status: "ready", account: session.user, workspace });
          }
        } catch (error) {
          if (error instanceof ApiError && error.status === 401 && !controller.signal.aborted) {
            setState({ status: "signed-out", providers: session.providers });
            return;
          }
          throw error;
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({ status: "error", message: error instanceof Error ? error.message : "Could not load your agent." });
        }
      }
    }
    void initialize();
    return () => controller.abort();
  }, [attempt]);

  const account = state.status === "ready" ? state.account : null;
  return (
    <>
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex min-h-16 max-w-[82rem] flex-wrap items-center justify-between gap-x-5 px-4 py-1 sm:px-8">
          <a href="/" className="inline-flex min-h-11 items-center gap-2 font-bold">
            <ArrowLeft size={17} aria-hidden="true" />
            Vendor Exit
          </a>
          {account && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-4">
              <span className="min-w-0 text-sm wrap-anywhere text-ink-2">{account.name || account.login}</span>
              <form method="post" action="/auth/signout">
                <button className="min-h-11 cursor-pointer text-sm font-semibold underline-offset-4 hover:underline" type="submit">
                  Sign out
                </button>
              </form>
            </div>
          )}
        </div>
      </header>
      {state.status === "ready" ? (
        <AgentWorkspace initial={state.workspace} onSessionExpired={reload} />
      ) : (
        <main className="mx-auto max-w-[44rem] px-4 py-14 sm:px-8 sm:py-24">
          <div className="border-t-2 border-ink pt-5">
            <h1 className="font-serif text-4xl sm:text-5xl">
              {state.status === "signed-out" ? "Sign in to your agent" : "Your exit agent"}
            </h1>
            {state.status === "loading" && <p className="mt-4 text-ink-2" role="status">Loading your agent…</p>}
            {state.status === "error" && (
              <>
                <p className="mt-4 text-blocked" role="alert">{state.message}</p>
                <button type="button" className="agent-button mt-4" onClick={reload}>Try again</button>
              </>
            )}
            {state.status === "signed-out" && (
              <>
                {state.providers.github && (
                  <p className="mt-4 text-ink-2">Vendor Exit uses your public GitHub profile to identify your agent.</p>
                )}
                <div className="mt-5 flex flex-wrap gap-3">
                  {state.providers.github && (
                    <a className="agent-button agent-button-primary" href="/auth/github?returnTo=/agent">Continue with GitHub</a>
                  )}
                  {state.providers.google && (
                    <a className="agent-button" href="/auth/google?returnTo=/agent">Continue with Google</a>
                  )}
                  {!state.providers.github && !state.providers.google && (
                    <p role="status">Sign-in is currently unavailable.</p>
                  )}
                </div>
              </>
            )}
          </div>
        </main>
      )}
    </>
  );
}
