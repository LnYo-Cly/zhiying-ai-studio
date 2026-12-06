"use client";

// H3 审批卡：durable APPROVAL wait 的画布操作/生成提议。批准/拒绝投递进 wait 后
// 后端续跑同一 execution；「本会话批准」只对画布操作生效。
// G8：生成审批展示报价预估 + 关键参数；「不再询问」与 Composer 确认卡同一份偏好
// （generation-confirm-prefs），打开后 request_generation 走 use-agent-preview 自动放行。

import { useState } from "react";
import { Check, ShieldCheck, X, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Task, TaskContent, TaskItem, TaskTrigger } from "@/components/ai-elements/task";
import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import { batchWaitItems } from "@/lib/zhiying/studio-agent/batch-approval";
import type { BatchApprovalDecisionBody } from "@/lib/zhiying/studio-agent/types";
import { readGenerationAutoAllow, writeGenerationAutoAllow } from "../canvas/generation-confirm-prefs";
import { AgentBatchApprovalCard } from "./agent-batch-approval-card";

/** 审批参数里找得到数字成本才显示；没有就显式降级，不捏造数字。 */
function generationCost(payload?: Record<string, unknown>): number | null {
  if (!payload) return null;
  for (const key of ["estimatedCredits", "creditCost", "credits", "cost"]) {
    const value = Number(payload[key]);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return null;
}

function generationParams(payload?: Record<string, unknown>): { label: string; value: string }[] {
  if (!payload) return [];
  const rows: { label: string; value: string }[] = [];
  const push = (label: string, key: string) => {
    const value = payload[key];
    if ((typeof value === "string" && value) || typeof value === "number") rows.push({ label, value: String(value) });
  };
  push("模型", "modelId");
  push("模态", "modality");
  push("比例", "aspectRatio");
  push("比例", "ratio");
  push("时长", "durationSeconds");
  push("画质", "quality");
  push("分辨率", "resolution");
  push("数量", "count");
  return rows.slice(0, 6);
}

export function AgentPreviewTask({ preview, onApply, onCancel, onApproveSession, sessionId, onSubmitBatch }: {
  preview: AgentOperationPreview;
  onApply: () => void;
  /** 拒绝审批；note 会随决议投递，续跑的 Agent 能看到原因（settleReason: user_denied + note）。 */
  onCancel: (note?: string) => void;
  onApproveSession?: () => void;
  /** Y7-PR3：批量审批需要 quote 接口，因此额外拿到会话 id 与决议投递回调。 */
  sessionId?: string | null;
  onSubmitBatch?: (body: BatchApprovalDecisionBody) => Promise<void>;
}) {
  const isGeneration = preview.toolName === "request_generation";
  const needConfirm = preview.operations.some((operation) => operation.confirmRequired);
  const payload = isGeneration ? preview.operations[0]?.payload : undefined;
  // 显式 items[] 才是批（单条 = items.length 1）；旧扁平 payload 继续走下面的单条卡。
  const batchItems = isGeneration ? batchWaitItems(payload) : null;
  const cost = generationCost(payload);
  const params = generationParams(payload);
  const [autoAllow, setAutoAllow] = useState(() => readGenerationAutoAllow());
  const [rejecting, setRejecting] = useState(false);
  const [rejectNote, setRejectNote] = useState("");
  if (batchItems) {
    return <AgentBatchApprovalCard preview={preview} sessionId={sessionId} onSubmit={onSubmitBatch} />;
  }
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
          <div className="mt-2 space-y-1.5 rounded-md border border-line-soft bg-surface-panel px-2.5 py-1.5 text-[11px] leading-5 text-ink-muted" data-agent-generation-estimate>
            <div className="flex items-baseline gap-1.5">
              <Zap className="size-3 translate-y-px text-accent-warning" />
              {cost !== null
                ? <span className="font-semibold text-ink" data-confirm-cost>≈ {cost} 积分</span>
                : <span>积分成本以提交时后端冻结为准</span>}
            </div>
            {params.length ? (
              <div className="flex flex-wrap gap-1" data-confirm-params>
                {params.map((param, index) => (
                  <span key={`${param.label}-${index}`} className="rounded-full border border-line bg-ink/5 px-2 py-0.5 text-[10px] text-ink-soft">
                    {param.label} {param.value}
                  </span>
                ))}
              </div>
            ) : null}
            <p>批准后将创建生成任务并冻结对应积分；Agent 会拿到任务 ID 继续执行。</p>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-ink-muted select-none">
              <input
                type="checkbox"
                className="size-3 accent-accent-info"
                checked={autoAllow}
                onChange={(event) => { setAutoAllow(event.target.checked); writeGenerationAutoAllow(event.target.checked); }}
                data-confirm-auto-allow
              />
              不再询问（自动放行付费生成）
            </label>
          </div>
        ) : null}
        {rejecting ? (
          <div className="mt-3 space-y-1.5" data-agent-reject-note>
            <Textarea
              autoFocus
              rows={2}
              maxLength={500}
              value={rejectNote}
              onChange={(event) => setRejectNote(event.target.value)}
              placeholder="拒绝原因（可选）：告诉 Agent 哪里要改，续跑时它会读到…"
              className="min-h-[52px] text-[11px]"
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                className="h-8 flex-1 justify-center text-xs font-bold"
                onClick={() => onCancel(rejectNote.trim() || undefined)}
              ><X data-icon="inline-start" />确认拒绝</Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-xs font-bold"
                onClick={() => { setRejecting(false); setRejectNote(""); }}
              >取消</Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" className="h-8 flex-1 justify-center text-xs font-bold" onClick={onApply}><Check data-icon="inline-start" />{needConfirm ? "确认并批准" : "批准"}</Button>
            {!isGeneration && onApproveSession ? (
              <Button size="sm" variant="secondary" className="h-8 text-xs font-bold" onClick={onApproveSession} title="批准后，本会话内后续画布操作自动应用"><ShieldCheck data-icon="inline-start" />本会话批准</Button>
            ) : null}
            <Button size="sm" variant="outline" className="h-8 text-xs font-bold" onClick={() => setRejecting(true)}><X data-icon="inline-start" />拒绝</Button>
          </div>
        )}
      </TaskContent>
    </Task>
  );
}
