"use client";

// workspace.ops.preview / generationIntents 的画布操作提议卡：
// 语义并入 task + confirmation（替代手写 AgentPreviewCard）。

import { Check, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Task, TaskContent, TaskItem, TaskTrigger } from "@/components/ai-elements/task";
import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";

export function AgentPreviewTask({ preview, onApply, onCancel }: { preview: AgentOperationPreview; onApply: () => void; onCancel: () => void }) {
  const needConfirm = preview.operations.some((operation) => operation.confirmRequired);
  return (
    <Task className="rounded-2xl border border-line bg-surface-popover p-2.5" data-agent-preview>
      <div className="flex items-start justify-between gap-3">
        <TaskTrigger title="操作预览（确认后同步画布）" />
        <Badge variant="secondary">待确认</Badge>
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
        <div className="mt-3 flex gap-2">
          <Button size="sm" className="h-8 flex-1 justify-center text-xs font-bold" onClick={onApply}><Check data-icon="inline-start" />{needConfirm ? "确认并应用" : "应用"}</Button>
          <Button size="sm" variant="outline" className="h-8 text-xs font-bold" onClick={onCancel}><X data-icon="inline-start" />取消</Button>
        </div>
      </TaskContent>
    </Task>
  );
}
