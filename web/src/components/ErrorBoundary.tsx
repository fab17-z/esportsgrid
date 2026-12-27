import { Component, type ReactNode } from "react";

/** Keeps one broken page (or a stale file after a redeploy) from blanking the whole app. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-semibold">This page couldn't load</h1>
        <p className="text-sm text-muted">{this.state.error.message}</p>
        <button className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-elevated" onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}
