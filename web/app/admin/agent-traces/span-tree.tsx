"use client";

// span 树：parentSpanId 装配缩进层级 + 相对 trace 时间窗的甘特窄条；
// 点行展开 attributes/events/metrics（后端 TraceMasker 已脱敏）。

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CodeBlock, CodeBlockCopyButton } from "@/components/ai-elements/code-block";
import { buildSpanRows, type AgentTraceSpan, type SpanTreeRow } from "@/lib/zhiying/admin/agent-trace";
import { formatDurationMs } from "@/lib/zhiying/admin/format-duration";

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined) return null;
  return (
    <div>
      <div className="mb-0.5 text-[11px] font-bold text-muted-foreground">{label}</div>
      <CodeBlock
        code={JSON.stringify(value, null, 2)}
        language="json"
        className="max-h-48 overflow-auto rounded-md border border-border"
        showLineNumbers={false}
      >
        <CodeBlockCopyButton size="icon-sm" variant="ghost" />
      </CodeBlock>
    </div>
  );
}

function SpanRow({ row, window }: { row: SpanTreeRow; window: { start: number; end: number } }) {
  const [open, setOpen] = useState(false);
  const { span, depth } = row;
  const failed = span.status === "ERROR" || !!span.error;
  const total = Math.max(1, window.end - window.start);
  const offset = span.startMs === null ? 0 : Math.min(100, Math.max(0, ((span.startMs - window.start) / total) * 100));
  const width = span.durationMs === null ? 0 : Math.min(100 - offset, (span.durationMs / total) * 100);
  return (
    <div className={failed ? "rounded-md bg-destructive/5" : undefined}>
      <button
        type="button"
        className="flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-muted/50"
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronRight className={`size-3 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2" style={{ paddingLeft: depth * 14 }}>
            <span className="truncate font-mono text-[11px]">{span.name}</span>
            <span className="shrink-0 text-[11px] text-muted-foreground">{span.type}</span>
            {failed ? <Badge variant="destructive" className="h-4 px-1 text-[11px]">错误</Badge> : null}
          </div>
          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full ${failed ? "bg-destructive" : "bg-primary/70"}`}
              style={{ marginLeft: `${offset}%`, width: `${Math.max(width, 0.5)}%` }}
            />
          </div>
        </div>
        <span className="shrink-0 tabular-nums text-[11px] text-muted-foreground">
          {formatDurationMs(span.durationMs)}
        </span>
      </button>
      {open ? (
        <div className="ml-6 space-y-2 border-l border-border px-3 pb-2 pt-1">
          {span.error ? (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-2 font-mono text-[11px] text-destructive">
              {span.error}
            </div>
          ) : null}
          <JsonBlock label="attributes" value={span.attributes} />
          <JsonBlock label="events" value={span.events} />
          <JsonBlock label="metrics" value={span.metrics} />
        </div>
      ) : null}
    </div>
  );
}

export function SpanTree({ spans }: { spans: AgentTraceSpan[] }) {
  const rows = buildSpanRows(spans);
  const starts = spans.map((s) => s.startMs).filter((v): v is number => v !== null);
  const ends = spans.map((s) => s.endMs).filter((v): v is number => v !== null);
  if (!rows.length) return <p className="p-4 text-xs text-muted-foreground">该 trace 无 span 记录。</p>;
  const windowStart = starts.length ? Math.min(...starts) : 0;
  const windowEnd = ends.length ? Math.max(...ends) : windowStart + 1;
  return (
    <div className="space-y-0.5">
      {rows.map((row) => (
        <SpanRow key={row.span.spanId} row={row} window={{ start: windowStart, end: windowEnd }} />
      ))}
    </div>
  );
}
