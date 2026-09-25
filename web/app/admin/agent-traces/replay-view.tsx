"use client";

// 回放视图（契约 §11.2 POST /{runId}/replay）：按捕获的 NodeIoRecord 序列
// 只读重放——模型输出取捕获值，工具不重跑副作用，逐步时间线展示。

import { useState } from "react";
import { LoaderCircle, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { replayAgentTrace, type AgentTraceReplayStep } from "@/lib/zhiying/admin/agent-trace";

function StepValue({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="mt-1">
      <span className="text-[11px] font-bold text-muted-foreground">{label}</span>
      <pre className="mt-0.5 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-background p-2 font-mono text-[11px]">
        {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

function StepCard({ step }: { step: AgentTraceReplayStep }) {
  const failed = !!step.error || step.status === "ERROR" || step.status === "failed";
  return (
    <div className={`rounded-md border p-3 ${failed ? "border-destructive/40 bg-destructive/5" : "border-border/60"}`}>
      <div className="flex items-center gap-2">
        <span className="grid size-5 shrink-0 place-items-center rounded bg-muted font-mono text-[11px] tabular-nums">
          {step.seq ?? "·"}
        </span>
        <span className="truncate text-xs font-medium">{step.name ?? step.nodeType ?? "步骤"}</span>
        {step.nodeType ? <Badge variant="outline" className="h-4 px-1 text-[11px]">{step.nodeType}</Badge> : null}
        {failed ? <Badge variant="destructive" className="h-4 px-1 text-[11px]">失败</Badge> : null}
      </div>
      <StepValue label="model input" value={step.modelInput} />
      <StepValue label="model output" value={step.modelOutput} />
      <StepValue label="tool args" value={step.toolArgs} />
      <StepValue label="tool result" value={step.toolResult} />
      {step.error ? <p className="mt-1 break-all font-mono text-[11px] text-destructive">{step.error}</p> : null}
    </div>
  );
}

export function ReplayView({ runId }: { runId: string }) {
  const [steps, setSteps] = useState<AgentTraceReplayStep[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setLoading(true);
    setError(null);
    try {
      const replay = await replayAgentTrace(runId);
      setSteps(replay.steps);
    } catch (err) {
      setError(err instanceof Error ? err.message : "回放失败。");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          按捕获 IO 只读重放：模型输出取捕获值，工具不重跑副作用、不扣积分。
        </p>
        <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => void run()}>
          {loading ? <LoaderCircle className="animate-spin" /> : <Play />}
          {steps ? "重新回放" : "回放"}
        </Button>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {steps ? (
        steps.length ? (
          <div className="space-y-2">
            {steps.map((step, index) => (
              <StepCard key={step.seq ?? index} step={step} />
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">该 run 无捕获记录（JSONL 缺失或已过期）。</p>
        )
      ) : null}
    </div>
  );
}
