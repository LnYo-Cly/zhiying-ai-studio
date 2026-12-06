"use client";

// 契约 §10.1 AgentMessagePart → AI Elements 件渲染。词表即组件，无第二套模型。
// F2：连续 tool parts ≥2 折叠成组；连续 task parts 归并为计划进度卡。

import { Badge } from "@/components/ui/badge";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "@/components/ai-elements/reasoning";
import { MessageResponse } from "@/components/ai-elements/message";
import {
  Source,
  Sources,
  SourcesContent,
  SourcesTrigger,
} from "@/components/ai-elements/sources";
import type { AgentMessagePart } from "@/lib/zhiying/studio-agent/types";
import { AgentCompactionDivider } from "./agent-compaction-divider";
import { AgentToolCard, type AgentToolPart } from "./agent-tool-card";
import { AgentToolGroup } from "./agent-tool-group";
import { AgentPlanCard, type AgentTaskPart } from "./agent-plan-card";

type PartRun =
  | { kind: "tools"; tools: AgentToolPart[]; key: string }
  | { kind: "tasks"; tasks: AgentTaskPart[]; key: string }
  | { kind: "single"; part: AgentMessagePart; key: string };

/** 顺序扫描 parts：相邻同类段归并为一个渲染单元，键取段首 part 的稳定 id。 */
function groupPartRuns(parts: AgentMessagePart[]): PartRun[] {
  const runs: PartRun[] = [];
  for (const part of parts) {
    // ask_user 的题面与交互由 Questionnaire 权威渲染，工具卡/组不再出现。
    if (part.type === "tool" && part.toolName === "ask_user") continue;
    const key = partKey(part);
    const last = runs[runs.length - 1];
    if (part.type === "tool" && last?.kind === "tools") { last.tools.push(part); continue; }
    if (part.type === "task" && last?.kind === "tasks") { last.tasks.push(part); continue; }
    if (part.type === "tool") { runs.push({ kind: "tools", tools: [part], key }); continue; }
    if (part.type === "task") { runs.push({ kind: "tasks", tasks: [part], key }); continue; }
    runs.push({ kind: "single", part, key });
  }
  return runs;
}

export function AgentMessageParts({ parts, canvasNodeIds, onLocateNode }: {
  parts: AgentMessagePart[];
  /** 当前画布节点 id（工具结果定位用）；缺省时不渲染「在画布定位」。 */
  canvasNodeIds?: ReadonlySet<string>;
  onLocateNode?: (nodeId: string) => void;
}) {
  // 稳定 key：流式归并时数组下标会漂移，优先用协议内 id（partId/callId/taskId/sourceId/fileId）。
  return <>{groupPartRuns(parts).map((run) => {
    if (run.kind === "tools") {
      return run.tools.length > 1
        ? <AgentToolGroup key={run.key} tools={run.tools} canvasNodeIds={canvasNodeIds} onLocateNode={onLocateNode} />
        : <AgentToolCard key={run.key} part={run.tools[0]} canvasNodeIds={canvasNodeIds} onLocateNode={onLocateNode} />;
    }
    if (run.kind === "tasks") return <AgentPlanCard key={run.key} tasks={run.tasks} />;
    return <AgentMessagePartView key={run.key} part={run.part} streaming={run.part.type === "text" || run.part.type === "reasoning" ? run.part.state === "streaming" : false} />;
  })}</>;
}

function partKey(part: AgentMessagePart): string {
  if ("partId" in part && part.partId) return `${part.type}:${part.partId}`;
  if ("callId" in part && part.callId) return `${part.type}:${part.callId}`;
  if ("taskId" in part && part.taskId) return `${part.type}:${part.taskId}`;
  if ("sourceId" in part && part.sourceId) return `${part.type}:${part.sourceId}`;
  if ("fileId" in part && part.fileId) return `${part.type}:${part.fileId}`;
  return part.type;
}

function AgentMessagePartView({ part, streaming }: { part: AgentMessagePart; streaming: boolean }) {
  switch (part.type) {
    case "text":
      return <MessageResponse className="text-xs leading-5">{part.text}</MessageResponse>;
    case "reasoning":
      return (
        <Reasoning className="mb-2" isStreaming={streaming}>
          <ReasoningTrigger className="text-[11px]" getThinkingMessage={(isStreaming) => (isStreaming ? <span className="animate-pulse">思考中…</span> : <span>已思考</span>)} />
          <ReasoningContent className="mt-1 text-[11px] leading-4">{part.text}</ReasoningContent>
        </Reasoning>
      );
    case "source":
      return (
        <Sources>
          <SourcesTrigger count={1} className="text-[11px]"><span className="font-medium">引用</span><span className="text-muted-foreground">{part.label}</span></SourcesTrigger>
          <SourcesContent>{part.uri ? <Source href={part.uri} title={part.label} /> : <span className="font-medium">{part.label}</span>}</SourcesContent>
        </Sources>
      );
    case "file":
      return <Badge variant="outline" className="text-[10px]">{part.kind === "asset" ? "资源" : "节点"} · {part.label ?? part.fileId}</Badge>;
    case "compaction":
      return <AgentCompactionDivider part={part} />;
    default:
      return null;
  }
}
