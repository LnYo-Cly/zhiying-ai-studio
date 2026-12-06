"use client";

// F2：连续 task parts 渲染为独立计划进度卡——步骤列表 + 状态徽标 + 完成度。
// 契约 §10.1 task.updated 即计划步的增量更新通道，卡随 parts 流式生长。

import { CheckCircleIcon, CircleIcon, ListChecksIcon, XCircleIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { AgentMessagePart } from "@/lib/zhiying/studio-agent/types";

export type AgentTaskPart = Extract<AgentMessagePart, { type: "task" }>;

const STATUS_LABEL: Record<string, string> = { created: "待开始", running: "进行中", done: "已完成", failed: "失败" };

function statusIcon(status: string) {
  if (status === "done") return <CheckCircleIcon className="size-3.5 shrink-0 text-accent-success" />;
  if (status === "failed") return <XCircleIcon className="size-3.5 shrink-0 text-accent-danger" />;
  if (status === "running") return <CircleIcon className="size-3.5 shrink-0 animate-pulse text-accent-info" />;
  return <CircleIcon className="size-3.5 shrink-0 text-muted-foreground" />;
}

export function AgentPlanCard({ tasks }: { tasks: AgentTaskPart[] }) {
  const done = tasks.filter((task) => task.status === "done").length;
  const failed = tasks.filter((task) => task.status === "failed").length;
  const running = tasks.some((task) => task.status === "running");
  return (
    <div className="mb-2 w-full rounded-lg border p-2.5" data-agent-plan-card>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium">
          <ListChecksIcon className="size-4 text-muted-foreground" />
          执行计划
        </span>
        <Badge variant={failed ? "destructive" : done === tasks.length ? "secondary" : "outline"} className="text-[11px]">
          {failed ? `${failed} 失败` : running ? `进行中 ${done}/${tasks.length}` : `${done}/${tasks.length}`}
        </Badge>
      </div>
      <ul className="mt-2 space-y-1">
        {tasks.map((task) => (
          <li key={task.taskId} className="flex items-start gap-2 text-xs leading-5">
            <span className="mt-0.5">{statusIcon(task.status)}</span>
            <span className="min-w-0 flex-1">
              <span className={task.status === "done" ? "text-muted-foreground line-through" : "text-foreground"}>{task.title}</span>
              {task.detail ? (
                <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                  {Object.entries(task.detail).slice(0, 4).map(([key, value]) => `${key}: ${String(value)}`).join(" · ")}
                </span>
              ) : null}
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground">{STATUS_LABEL[task.status] ?? task.status}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
