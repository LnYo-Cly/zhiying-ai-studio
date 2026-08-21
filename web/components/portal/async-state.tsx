import { AlertCircle, Inbox, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function LoadingSkeleton({ className = "" }: { className?: string }) {
  return <Skeleton aria-hidden="true" className={cn("rounded-xl", className)} />;
}

export function AsyncStateCard({ kind, title, body, onRetry }: { kind: "empty" | "error"; title: string; body: string; onRetry?: () => void }) {
  return (
    <Empty className="min-h-36 rounded-2xl border border-line-soft bg-surface-hover/40 px-5 py-8" role={kind === "error" ? "alert" : undefined}>
      <EmptyHeader>
        <EmptyMedia variant="icon" className="bg-transparent text-ink-floor">{kind === "error" ? <AlertCircle /> : <Inbox />}</EmptyMedia>
        <EmptyTitle className="text-ink-soft">{title}</EmptyTitle>
        <EmptyDescription className="text-ink-floor">{body}</EmptyDescription>
      </EmptyHeader>
      {kind === "error" && onRetry ? (
        <Button type="button" variant="outline" className="mt-2 border-line bg-transparent text-ink-soft hover:bg-surface-hover hover:text-ink" onClick={onRetry}>
          <RefreshCcw data-icon="inline-start" />
          重试
        </Button>
      ) : null}
    </Empty>
  );
}
