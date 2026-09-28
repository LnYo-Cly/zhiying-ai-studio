"use client";

// 工具 / Ops 维度视图：trace 内 TOOL span 的调用清单，
// workspace_propose_ops 等批次展开为 kind 分布 + 逐 op 摘要 + 裁决结果。
// 宿主 apply 回执（opsApplied/opsSkipped/skippedKinds）随批准投递写进
// 续跑 TOOL span 的 output 属性——skipped 在这里是持久数据，不再伪造。

import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { CodeBlock, CodeBlockCopyButton } from "@/components/ai-elements/code-block";
import { formatDurationMs } from "@/lib/zhiying/admin/format-duration";
import type { AgentTraceSpan } from "@/lib/zhiying/admin/agent-trace";
import {
  describeOp,
  opKindCounts,
  toolCallsFromSpans,
  type ToolCallOutcome,
  type ToolCallView,
} from "@/lib/zhiying/admin/observability-ops";

const OUTCOME_META: Record<
  ToolCallOutcome,
  { label: string; variant: "secondary" | "destructive" | "outline" | "default" }
> = {
  applied: { label: "已应用/已提交", variant: "secondary" },
  denied: { label: "已拒绝", variant: "outline" },
  error: { label: "失败", variant: "destructive" },
  done: { label: "完成", variant: "outline" },
  open: { label: "无结果", variant: "outline" },
};

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined) return null;
  return (
    <div>
      <div className="mb-0.5 text-[11px] font-bold text-muted-foreground">{label}</div>
      <CodeBlock
        code={typeof value === "string" ? value : JSON.stringify(value, null, 2)}
        language="json"
        className="max-h-40 overflow-auto rounded-md border border-border"
        showLineNumbers={false}
      >
        <CodeBlockCopyButton size="icon-sm" variant="ghost" />
      </CodeBlock>
    </div>
  );
}

function OpsBatchList({ call }: { call: ToolCallView }) {
  if (!call.ops.length) return null;
  return (
    <div>
      <div className="mb-0.5 text-[11px] font-bold text-muted-foreground">
        ops（{call.ops.length} 个模型提议
        {call.opsApplied !== null || call.opsSkipped !== null ? (
          <>
            ，宿主应用 {call.opsApplied ?? 0}
            {call.opsSkipped ? `，跳过 ${call.opsSkipped}` : ""}
          </>
        ) : null}
        ）
      </div>
      {call.skippedKinds.length ? (
        <div className="mb-1 flex flex-wrap items-center gap-1">
          <span className="text-[11px] text-muted-foreground">skipped kinds:</span>
          {call.skippedKinds.map((kind) => (
            <Badge key={kind} variant="outline" className="h-4 px-1 font-mono text-xs">
              {kind}
            </Badge>
          ))}
        </div>
      ) : null}
      <div className="divide-y divide-border/50 rounded-md border border-border/60">
        {call.ops.map((op, index) => (
          <div key={index} className="flex items-baseline gap-2 px-2 py-1">
            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {index + 1}
            </span>
            <Badge variant="outline" className="h-4 shrink-0 px-1 font-mono text-xs">
              {typeof op.kind === "string" && op.kind ? op.kind : "(无 kind)"}
            </Badge>
            <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
              {describeOp(op)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ToolCallCard({ call }: { call: ToolCallView }) {
  const [open, setOpen] = useState(false);
  const outcome = OUTCOME_META[call.outcome];
  const opKinds = useMemo(() => opKindCounts([call]), [call]);
  const summary = typeof call.argumentsObj?.summary === "string" ? call.argumentsObj.summary : null;
  const outputMessage =
    typeof call.outputObj?.message === "string" ? call.outputObj.message : null;
  return (
    <div className={call.outcome === "error" ? "rounded-md bg-destructive/5" : undefined}>
      <button
        type="button"
        className="flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-muted/50 focus-visible:ring-1 focus-visible:ring-ring"
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronRight
          className={`size-3 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-mono text-xs">{call.toolName}</span>
            <Badge variant={outcome.variant} className="h-4 px-1 text-[11px]">
              {outcome.label}
            </Badge>
            {call.ops.length ? (
              <span className="text-[11px] text-muted-foreground">ops×{call.ops.length}</span>
            ) : null}
            {call.opsSkipped !== null && call.opsSkipped > 0 ? (
              <Badge variant="outline" className="h-4 px-1 text-[11px] text-amber-600 border-amber-500/40">
                跳过×{call.opsSkipped}
              </Badge>
            ) : null}
            {opKinds.slice(0, 4).map((entry) => (
              <span key={entry.kind} className="font-mono text-xs text-muted-foreground">
                {entry.kind}×{entry.count}
              </span>
            ))}
            {opKinds.length > 4 ? (
              <span className="text-[11px] text-muted-foreground">+{opKinds.length - 4}</span>
            ) : null}
          </div>
          {summary ? (
            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{summary}</div>
          ) : null}
        </div>
        <span className="shrink-0 tabular-nums text-[11px] text-muted-foreground">
          {formatDurationMs(call.durationMs)}
        </span>
      </button>
      {open ? (
        <div className="ml-6 space-y-2 border-l border-border px-3 pb-2 pt-1">
          {call.span.error ? (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-2 font-mono text-xs text-destructive">
              {call.span.error}
            </div>
          ) : null}
          {outputMessage ? (
            <div className="text-[11px] text-muted-foreground">{outputMessage}</div>
          ) : null}
          <OpsBatchList call={call} />
          {call.callId ? (
            <div className="font-mono text-xs text-muted-foreground">callId {call.callId}</div>
          ) : null}
          <JsonBlock label="arguments" value={call.argumentsObj ?? call.argumentsRaw} />
          <JsonBlock label="output" value={call.outputObj ?? call.outputRaw} />
        </div>
      ) : null}
    </div>
  );
}

export function ToolOpsView({ spans }: { spans: AgentTraceSpan[] }) {
  const calls = useMemo(() => toolCallsFromSpans(spans), [spans]);
  const kindCounts = useMemo(() => opKindCounts(calls), [calls]);
  const opsTotal = calls.reduce((sum, call) => sum + call.ops.length, 0);
  const skippedTotal = calls.reduce((sum, call) => sum + (call.opsSkipped ?? 0), 0);
  if (!calls.length) {
    return (
      <p className="p-4 text-xs text-muted-foreground">
        该 trace 无已完成的工具调用（TOOL span）。审批挂起的调用在裁决交付后才落 trace。
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] text-muted-foreground">
        <span>
          工具调用 <span className="font-mono tabular-nums text-foreground">{calls.length}</span>
        </span>
        <span>
          ops 提议 <span className="font-mono tabular-nums text-foreground">{opsTotal}</span>
        </span>
        {skippedTotal > 0 ? (
          <span>
            ops 跳过 <span className="font-mono tabular-nums text-amber-600">{skippedTotal}</span>
          </span>
        ) : null}
        {kindCounts.map((entry) => (
          <span key={entry.kind} className="font-mono">
            {entry.kind}×{entry.count}
          </span>
        ))}
      </div>
      <div className="space-y-0.5">
        {calls.map((call) => (
          <ToolCallCard key={call.span.spanId} call={call} />
        ))}
      </div>
    </div>
  );
}
