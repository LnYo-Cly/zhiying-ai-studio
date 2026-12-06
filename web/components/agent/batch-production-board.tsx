"use client";

// Y7-PR3 制作看板（设计 §3.9）：Agent 侧栏内、聊天流与 composer 之间，可折叠。
// 每项：序号、模型、关键规格、状态、taskId 短码、错误摘要；操作只有重试（failed 且批未收口）
// 与取消（非终态）。不画进度百分比——provider 没有统一百分比字段，只呈现已知状态。

import { useEffect, useState } from "react";
import { LocateFixedIcon, Loader2Icon, RotateCwIcon, XIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Task, TaskContent, TaskItem, TaskTrigger } from "@/components/ai-elements/task";
import {
  batchItemStatusLabel, batchStatusLabel, isBatchOpen, shortId, specSummary,
} from "@/lib/zhiying/studio-agent/batch-approval";
import type { GenerationBatchDetail, GenerationBatchItemView } from "@/lib/zhiying/studio-agent/types";

export type BatchProductionBoardProps = {
  detail: GenerationBatchDetail | null;
  error?: string | null;
  onCancel: () => void;
  onRetry: (index: number) => void;
  /** 批项 → 结果所在画布节点；宿主负责解析（看板不认识画布）。null = 该项还没有落点。 */
  resolveItemNodeId?: (item: GenerationBatchItemView) => string | null;
  /** 宿主提供的定位能力；缺省时不出「在画布定位」，避免点了没反应的按钮。 */
  onLocateNode?: (nodeId: string) => void;
};

export function BatchProductionBoard({ detail, error, onCancel, onRetry, resolveItemNodeId, onLocateNode }: BatchProductionBoardProps) {
  const terminal = detail ? !isBatchOpen(detail.status) : false;
  const [open, setOpen] = useState(!terminal);
  // 批收口后折叠成一行摘要；失败项仍留在摘要里（设计 §3.9）。
  useEffect(() => { if (terminal) setOpen(false); }, [terminal]);

  if (!detail && !error) return null;
  if (!detail) {
    return <div data-batch-board role="alert" className="shrink-0 border-t border-line-soft bg-surface-input px-4 py-1.5 text-[11px] text-destructive">{error}</div>;
  }
  const succeeded = detail.items.filter((item) => item.status === "succeeded").length;
  const failed = detail.items.filter((item) => item.status === "failed").length;
  const cancelled = detail.items.filter((item) => item.status === "cancelled").length;
  const openBatch = isBatchOpen(detail.status);
  return (
    <Task
      open={open}
      onOpenChange={setOpen}
      data-batch-board
      className="shrink-0 border-t border-line-soft bg-surface-input px-4 py-1.5"
    >
      <div className="flex items-center justify-between gap-2">
        <TaskTrigger title="本批制作" className="min-w-0 flex-1" />
        <Badge variant={detail.status === "failed" ? "destructive" : "outline"} data-batch-board-status>{batchStatusLabel(detail.status)}</Badge>
        {openBatch ? (
          <Button size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-[10px] text-ink-muted hover:text-ink" data-batch-cancel onClick={onCancel}>
            <XIcon data-icon="inline-start" />取消
          </Button>
        ) : null}
      </div>
      <div data-batch-board-summary className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted">
        <span className="font-semibold text-ink-soft">{batchStatusLabel(detail.status)}</span>
        <span>已成功 {succeeded}/{detail.selectedCount}</span>
        {failed ? <span className="text-destructive">失败 {failed}</span> : null}
        {cancelled ? <span>取消 {cancelled}</span> : null}
        <span>· 冻结 {detail.totalCredits} 积分</span>
        <span className="font-mono text-[10px] text-ink-floor" title={detail.batchId}>{shortId(detail.batchId)}</span>
        {error ? <span className="text-destructive">{error}</span> : null}
      </div>
      <TaskContent className="mt-1.5">
        {detail.items.map((item) => {
          const taskError = item.task?.error;
          const canRetry = openBatch && item.selected && item.status === "failed";
          const itemNodeId = onLocateNode ? resolveItemNodeId?.(item) ?? null : null;
          return (
            <TaskItem key={item.index} data-batch-board-item={item.index} className="rounded-md border border-line-soft bg-surface-panel px-2 py-1.5 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="shrink-0 font-bold text-ink-soft">#{item.index + 1}</span>
                <span className="min-w-0 flex-1 truncate text-ink-muted">{item.modelId ?? "—"}</span>
                <span className="shrink-0 text-[10px] text-ink-floor">{specSummary(item.spec)}</span>
                <Badge variant={item.status === "failed" ? "destructive" : "secondary"} className="h-4 shrink-0 px-1.5 text-[10px]">
                  {item.status === "running" ? <Loader2Icon className="animate-spin" /> : null}
                  {batchItemStatusLabel(item.status)}
                </Badge>
                {item.taskId ? <span className="shrink-0 font-mono text-[10px] text-ink-floor" title={item.taskId}>{shortId(item.taskId)}</span> : null}
                {itemNodeId ? (
                  <Button size="sm" variant="ghost" className="h-6 shrink-0 gap-1 px-1.5 text-[10px] text-ink-muted hover:text-ink" data-batch-locate={item.index} onClick={() => onLocateNode?.(itemNodeId)}>
                    <LocateFixedIcon data-icon="inline-start" />在画布定位
                  </Button>
                ) : null}
                {canRetry ? (
                  <Button size="sm" variant="outline" className="h-6 shrink-0 gap-1 px-1.5 text-[10px]" data-batch-retry={item.index} onClick={() => onRetry(item.index)}>
                    <RotateCwIcon data-icon="inline-start" />重试
                  </Button>
                ) : null}
              </div>
              {taskError ? <p role="alert" className="mt-1 leading-4 text-destructive">{taskError.message || taskError.code}</p> : null}
            </TaskItem>
          );
        })}
      </TaskContent>
    </Task>
  );
}
