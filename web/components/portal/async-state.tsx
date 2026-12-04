import { AlertCircle, Inbox, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function LoadingSkeleton({ className = "" }: { className?: string }) {
  return <Skeleton className={cn("rounded-xl", className)} />;
}

/** 首页入口卡骨架：媒体位 + 图标/标题行 + 描述行（对位 PortalEntryCard 真实布局）。 */
export function EntryCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl" aria-hidden="true">
      <Skeleton className="aspect-video rounded-2xl" />
      <div className="flex h-[45px] items-center gap-1.5 px-2">
        <Skeleton className="size-4 shrink-0 rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-[3px] py-1">
          <Skeleton className="h-[13px] w-3/5 rounded" />
          <Skeleton className="h-[11px] w-4/5 rounded" />
        </div>
      </div>
    </div>
  );
}

/** 作品流卡骨架：封面比例位 + 标题 + 作者 + 指标行。 */
export function WorkCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-line-soft bg-surface-card" aria-hidden="true">
      <Skeleton className="aspect-[4/3] rounded-none" />
      <div className="flex flex-col gap-2 p-3">
        <Skeleton className="h-[14px] w-4/5 rounded" />
        <div className="flex items-center justify-between gap-2 pt-1">
          <Skeleton className="h-[12px] w-2/5 rounded" />
          <Skeleton className="h-[11px] w-1/4 rounded" />
        </div>
      </div>
    </div>
  );
}

/** 项目卡骨架：封面缩略位 + 标题行 + 时间/操作行。 */
export function ShelfCardSkeleton() {
  return (
    <div className="flex min-h-[128px] flex-col gap-3 rounded-2xl border border-line-soft bg-surface-card p-3.5" aria-hidden="true">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-[14px] w-3/5 rounded" />
        <Skeleton className="h-5 w-12 rounded-full" />
      </div>
      <div className="mt-auto flex items-center justify-between gap-2">
        <Skeleton className="h-[12px] w-1/3 rounded" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
    </div>
  );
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
