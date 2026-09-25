"use client";

// trace 详情抽屉：span 树 + 甘特窄条 + 回放视图两个 tab。

import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getAgentTrace,
  type AgentTraceDetail,
  type AgentTraceListItem,
} from "@/lib/zhiying/admin/agent-trace";
import { toolCallsFromSpans } from "@/lib/zhiying/admin/observability-ops";
import { SpanTree } from "./span-tree";
import { ReplayView } from "./replay-view";
import { ToolOpsView } from "./ops-view";

export function TraceDetailSheet({
  item,
  open,
  onOpenChange,
}: {
  item: AgentTraceListItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [detail, setDetail] = useState<AgentTraceDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !item) return;
    setDetail(null);
    setError(null);
    setLoading(true);
    getAgentTrace(item.traceId)
      .then(setDetail)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "加载 trace 详情失败。"))
      .finally(() => setLoading(false));
  }, [item, open]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="truncate font-mono text-sm">{item?.name ?? "Agent Trace"}</SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-x-4 gap-y-0.5 font-mono text-[11px]">
            <span>trace {item?.traceId}</span>
            <span>run {item?.runId}</span>
            <span>user {item?.userId || "—"}</span>
            <span>session {item?.sessionId}</span>
            {item?.error ? <span className="text-destructive">{item.error}</span> : null}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {loading ? (
            <p className="flex items-center gap-2 p-4 text-xs text-muted-foreground">
              <LoaderCircle className="size-3.5 animate-spin" /> 加载 span 树…
            </p>
          ) : null}
          {error ? <p className="p-4 text-xs text-destructive">{error}</p> : null}
          {detail ? (
            <Tabs defaultValue="spans" className="flex min-h-0 flex-col gap-2">
              <TabsList variant="line" className="justify-start">
                <TabsTrigger value="spans" className="text-xs">Span 树（{detail.spans.length}）</TabsTrigger>
                <TabsTrigger value="ops" className="text-xs">
                  工具/Ops（{toolCallsFromSpans(detail.spans).length}）
                </TabsTrigger>
                <TabsTrigger value="replay" className="text-xs">回放</TabsTrigger>
              </TabsList>
              <TabsContent value="spans"><SpanTree spans={detail.spans} /></TabsContent>
              <TabsContent value="ops"><ToolOpsView spans={detail.spans} /></TabsContent>
              <TabsContent value="replay"><ReplayView runId={detail.runId} /></TabsContent>
            </Tabs>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
