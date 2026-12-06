"use client";

// F2：同一条 assistant 消息内连续的 tool 调用折叠成组（契约 §10.1 parts 词表不变，
// 仅渲染层归并）。默认收起为摘要行；展开逐条查看入参/结果（组内仍是完整 Tool 卡）。

import { ChevronDownIcon, WrenchIcon } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { AgentToolCard, toolPartState, type AgentToolPart } from "./agent-tool-card";

type GroupTone = "muted" | "running" | "error" | "warning";

function groupStatusLabel(tools: AgentToolPart[]): { text: string; tone: GroupTone } {
  if (tools.some((tool) => tool.state === "running")) return { text: "进行中", tone: "running" };
  // 拒绝是工具的正常输出（用户拒绝时 ok=true），按卡片同一判定统计，避免把拒绝算成失败。
  const failed = tools.filter((tool) => toolPartState(tool) === "output-error").length;
  if (failed) return { text: `${failed} 失败`, tone: "error" };
  const denied = tools.filter((tool) => toolPartState(tool) === "output-denied").length;
  if (denied) return { text: `${denied} 已拒绝`, tone: "warning" };
  return { text: "已完成", tone: "muted" };
}

const toneClass: Record<GroupTone, string> = {
  error: "text-accent-danger",
  warning: "text-accent-warning",
  running: "text-muted-foreground animate-pulse",
  muted: "text-muted-foreground",
};

export function AgentToolGroup({ tools, canvasNodeIds, onLocateNode }: {
  tools: AgentToolPart[];
  canvasNodeIds?: ReadonlySet<string>;
  onLocateNode?: (nodeId: string) => void;
}) {
  const status = groupStatusLabel(tools);
  return (
    <Collapsible className="group not-prose mb-2 w-full rounded-md border" data-agent-tool-group>
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-4 rounded-md p-2.5 transition-colors hover:bg-surface-hover/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong">
        <span className="flex items-center gap-2">
          <WrenchIcon className="size-4 text-muted-foreground" />
          <span className="text-sm font-medium">工具调用 × {tools.length}</span>
          <span className={`text-xs ${toneClass[status.tone]}`}>{status.text}</span>
        </span>
        <ChevronDownIcon className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-1.5 p-2 pt-0">
        {tools.map((tool) => <AgentToolCard key={tool.callId} part={tool} compact canvasNodeIds={canvasNodeIds} onLocateNode={onLocateNode} />)}
      </CollapsibleContent>
    </Collapsible>
  );
}
