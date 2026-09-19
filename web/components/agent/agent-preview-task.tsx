"use client";

// H3 审批卡：durable APPROVAL wait 的画布操作/生成提议。批准/拒绝投递进 wait 后
// 后端续跑同一 execution；「本会话批准」只对画布操作生效（生成永远人工确认）。

import { Check, ShieldCheck, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Task, TaskContent, TaskItem, TaskTrigger } from "@/components/ai-elements/task";
import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";

export function AgentPreviewTask({ preview, onApply, onCancel, onApproveSession }: {
  preview: AgentOperationPreview;
  onApply: () => void;
  onCancel: () => void;
  onApproveSession?: () => void;
}) {
  const isGeneration = preview.toolName === "request_generation";
  const needConfirm = preview.operations.some((operation) => operation.confirmRequired);
  return (
    <Task className="rounded-2xl border border-line bg-surface-popover p-2.5" data-agent-preview>
      <div className="flex items-start justify-between gap-3">
        <TaskTrigger title={isGeneration ? "生成审批" : "画布操作审批"} />
        <Badge variant="secondary">待批准</Badge>
      </div>
      <TaskContent className="mt-2">
        {preview.operations.map((operation) => (
          <TaskItem key={operation.id} className="rounded-md border border-line-soft bg-surface-panel p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-ink-soft">{operation.title}</span>
              {operation.confirmRequired ? <Badge variant="outline" className="shrink-0 text-[10px]">需确认</Badge> : null}
            </div>
            <div className="mt-1 text-[11px] leading-5 text-ink-muted">{operation.summary}</div>
          </TaskItem>
        ))}
        {isGeneration ? (
          <div className="mt-2 rounded-md border border-line-soft bg-surface-panel px-2.5 py-1.5 text-[11px] leading-5 text-ink-muted">
            批准后将创建生成任务并冻结对应积分；Agent 会拿到任务 ID 继续执行。
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" className="h-8 flex-1 justify-center text-xs font-bold" onClick={onApply}><Check data-icon="inline-start" />{needConfirm ? "确认并批准" : "批准"}</Button>
          {!isGeneration && onApproveSession ? (
            <Button size="sm" variant="secondary" className="h-8 text-xs font-bold" onClick={onApproveSession} title="批准后，本会话内后续画布操作自动应用"><ShieldCheck data-icon="inline-start" />本会话批准</Button>
          ) : null}
          <Button size="sm" variant="outline" className="h-8 text-xs font-bold" onClick={onCancel}><X data-icon="inline-start" />拒绝</Button>
        </div>
      </TaskContent>
    </Task>
  );
}
