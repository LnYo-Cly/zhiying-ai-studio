"use client";

import { ListChecks, X } from "lucide-react";
import { useRef } from "react";

import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";

import { deriveActiveTasks, formatWaitDuration } from "./canvas-active-task-model";
import { Tip } from "./canvas-toolbar-chrome";
import { dispatchBatchTableIntent } from "@/lib/zhiying/batch-table-node";

export type CanvasActiveTaskPanelProps = {
  workflow: WorkflowDocument;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 复用画布既有 locateNode（选中 + 平移到节点）。 */
  onLocateNode: (nodeId: WorkflowNodeId) => void;
  /** 测试注入固定时钟；缺省取 Date.now()，随工作区轮询的每次重渲染前进。 */
  now?: number;
};

/**
 * 画布进行中任务面板（Y11b-2 K7）：从 workflow.nodes 派生，不另起轮询。
 * 取消走画布既有事件 zhiying:canvas-cancel-generation——提交接口调用与节点状态回写
 * 都在 use-workspace-generation-poller，与节点上生成中胶囊的取消是同一入口；
 * 批量表行没有单节点 submission，取消派发 batch-table cancel 意图（宿主同一消费点）。
 */
export function CanvasActiveTaskPanel({ workflow, open, onOpenChange, onLocateNode, now }: CanvasActiveTaskPanelProps) {
  const nowMs = now ?? Date.now();
  // 文档不存提交时间戳：按画布首次看到该 submission 的时刻计等待时长；任务结束后清掉该键，
  // 同一批量表重新发起时不会沿用上一轮的起点。
  const startedAtRef = useRef(new Map<string, number>());
  const tasks = deriveActiveTasks(workflow, nowMs, startedAtRef.current);
  const activeKeys = new Set(tasks.map((task) => task.submissionId));
  for (const key of startedAtRef.current.keys()) {
    if (!activeKeys.has(key)) startedAtRef.current.delete(key);
  }
  for (const task of tasks) {
    if (!startedAtRef.current.has(task.submissionId)) startedAtRef.current.set(task.submissionId, nowMs);
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tip label="进行中任务">
        <PopoverTrigger render={<button type="button" aria-label="进行中任务" className="relative grid size-full place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" />}>
          <ListChecks className="size-4" aria-hidden="true" />
          {tasks.length ? (
            <Badge data-active-task-count className="absolute -right-1 -top-1 h-4 min-w-4 justify-center rounded-full px-1 text-[11px] leading-none tabular-nums">{tasks.length}</Badge>
          ) : null}
        </PopoverTrigger>
      </Tip>
      <PopoverContent side="top" align="center" className="w-[340px] rounded-xl border border-line-strong bg-surface-toolbar p-3 text-ink-soft" data-active-task-panel>
        <div className="flex items-center justify-between px-1 pb-1.5">
          <span className="text-xs font-semibold text-ink">进行中任务</span>
          <span className="text-[11px] text-ink-muted">本画布 {tasks.length} 项</span>
        </div>
        {tasks.length ? (
          <div className="flex max-h-[360px] flex-col gap-1.5 overflow-y-auto" role="list">
            {tasks.map((task) => (
              <div key={task.nodeId} data-active-task-row role="listitem" className="rounded-lg border border-line-soft bg-surface-app/60 p-2">
                <button
                  type="button"
                  data-active-task-locate
                  onClick={() => onLocateNode(task.nodeId)}
                  aria-label={`定位并选中节点：${task.title}`}
                  className="block w-full rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-ink">{task.title}</span>
                    <span className="shrink-0 text-[11px] font-semibold tabular-nums text-ink-muted">{task.statusLabel} · {task.progress}%</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-muted">
                    <span>{task.kindLabel}</span>
                    <span>已等待 {formatWaitDuration(task.waitedMs)}</span>
                  </span>
                </button>
                <Progress value={task.progress} className="mt-1.5" aria-label={`${task.title} 进度`} />
                <div className="mt-1 flex justify-end">
                  <button
                    type="button"
                    data-active-task-cancel
                    aria-label={`取消生成：${task.title}`}
                    onClick={() => {
                      if (task.cancelKind === "batch-table") dispatchBatchTableIntent(task.nodeId, { type: "cancel" });
                      else window.dispatchEvent(new CustomEvent("zhiying:canvas-cancel-generation", { detail: { nodeId: task.nodeId } }));
                    }}
                    className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-ink-muted transition hover:bg-surface-hover hover:text-ink"
                  >
                    <X className="size-3" aria-hidden="true" />取消
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty data-active-task-empty className="gap-2 border-0 py-4">
            <EmptyHeader>
              <EmptyMedia variant="icon"><ListChecks className="size-4" /></EmptyMedia>
              <EmptyTitle>当前没有进行中的生成任务</EmptyTitle>
              <EmptyDescription>提交图片、视频或音频生成后，可在这里集中查看进度。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </PopoverContent>
    </Popover>
  );
}
