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
    <Empty className="min-h-36 rounded-2xl border border-white/[0.08] bg-white/[0.025] px-5 py-8" role={kind === "error" ? "alert" : undefined}>
      <EmptyHeader>
        <EmptyMedia variant="icon" className="bg-transparent text-white/45">{kind === "error" ? <AlertCircle /> : <Inbox />}</EmptyMedia>
        <EmptyTitle className="text-white/75">{title}</EmptyTitle>
        <EmptyDescription className="text-white/45">{body}</EmptyDescription>
      </EmptyHeader>
      {kind === "error" && onRetry ? (
        <Button type="button" variant="outline" className="mt-2 border-white/15 bg-transparent text-white/80 hover:bg-white/10 hover:text-white" onClick={onRetry}>
          <RefreshCcw data-icon="inline-start" />
          重试
        </Button>
      ) : null}
    </Empty>
  );
}
