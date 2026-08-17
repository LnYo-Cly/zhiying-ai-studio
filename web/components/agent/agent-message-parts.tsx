"use client";

// 契约 §10.1 AgentMessagePart → AI Elements 件渲染。词表即组件，无第二套模型。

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
import {
  Task,
  TaskContent,
  TaskItem,
  TaskTrigger,
} from "@/components/ai-elements/task";
import {
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "@/components/ai-elements/tool";
import type { AgentMessagePart } from "@/lib/zhiying/studio-agent/types";
import type { ToolUIPartState } from "ai";

const TASK_STATUS_LABEL: Record<string, string> = { created: "已创建", running: "进行中", done: "已完成", failed: "失败" };

function toolState(part: Extract<AgentMessagePart, { type: "tool" }>): ToolUIPartState {
  if (part.state === "running") return "input-available";
  return part.ok === false ? "output-error" : "output-available";
}

function toolErrorText(part: Extract<AgentMessagePart, { type: "tool" }>): string {
  const result = part.result ?? {};
  const candidates = [result.error, result.message, result.detail, result.reason]
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter(Boolean);
  if (candidates[0]) return candidates[0].slice(0, 240);
  return `工具「${part.toolName}」执行失败`;
}

function TaskStatusBadge({ status }: { status: string }) {
  const variant = status === "failed" ? "destructive" : status === "done" ? "secondary" : "outline";
  return <Badge variant={variant} className="text-[10px]">{TASK_STATUS_LABEL[status] ?? status}</Badge>;
}

export function AgentMessageParts({ parts }: { parts: AgentMessagePart[] }) {
  // 稳定 key：流式归并时数组下标会漂移，优先用协议内 id（partId/callId/taskId/sourceId/fileId）。
  return <>{parts.map((part) => <AgentMessagePartView key={partKey(part)} part={part} streaming={part.type === "text" || part.type === "reasoning" ? part.state === "streaming" : false} />)}</>;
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
    case "tool":
      // ask_user 的题面与交互由 Questionnaire 权威渲染，工具卡不再出现。
      if (part.toolName === "ask_user") return null;
      return (
        <Tool className="mb-2">
          <ToolHeader className="p-2" type="dynamic-tool" state={toolState(part)} toolName={part.toolName} title={part.toolName} />
          <ToolContent className="p-3 text-[11px]">
            {part.args ? <ToolInput input={part.args} /> : null}
            {part.result || part.ok === false ? (
              <ToolOutput
                output={part.result ?? { ok: part.ok }}
                errorText={part.ok === false ? toolErrorText(part) : undefined}
              />
            ) : null}
          </ToolContent>
        </Tool>
      );
    case "task":
      return (
        <Task className="mb-2">
          <TaskTrigger title={part.title} />
          <TaskContent className="mt-1 text-[11px]">
            <TaskItem><TaskStatusBadge status={part.status} /></TaskItem>
            {part.detail ? <TaskItem>{Object.entries(part.detail).slice(0, 6).map(([key, value]) => `${key}: ${String(value)}`).join(" · ")}</TaskItem> : null}
          </TaskContent>
        </Task>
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
    default:
      return null;
  }
}
