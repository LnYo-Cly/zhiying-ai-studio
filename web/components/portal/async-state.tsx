import { AlertCircle, Inbox, LoaderCircle, RefreshCcw } from "lucide-react";

export function LoadingSkeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-white/[0.06] ${className}`} aria-hidden="true" />;
}

export function AsyncStateCard({ kind, title, body, onRetry }: { kind: "loading" | "empty" | "error"; title: string; body: string; onRetry?: () => void }) {
  const Icon = kind === "loading" ? LoaderCircle : kind === "error" ? AlertCircle : Inbox;
  return (
    <div className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.025] px-5 py-8 text-center" role={kind === "error" ? "alert" : undefined}>
      <Icon className={`size-5 text-white/45 ${kind === "loading" ? "animate-spin" : ""}`} aria-hidden="true" />
      <p className="text-sm font-semibold text-white/75">{title}</p>
      <p className="max-w-md text-xs leading-5 text-white/45">{body}</p>
      {kind === "error" && onRetry ? (
        <button type="button" onClick={onRetry} className="mt-2 inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs font-semibold text-white/80 transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 active:scale-[0.96]">
          <RefreshCcw className="size-3.5" aria-hidden="true" />
          重试
        </button>
      ) : null}
    </div>
  );
}
