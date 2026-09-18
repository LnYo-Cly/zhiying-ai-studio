"use client";

// F2：同一条 assistant 消息内连续的 tool 调用折叠成组（契约 §10.1 parts 词表不变，
// 仅渲染层归并）。默认收起为摘要行；展开逐条查看入参/结果（组内仍是完整 Tool 卡）。

import { ChevronDownIcon, WrenchIcon } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { AgentToolCard, type AgentToolPart } from "./agent-tool-card";

function groupStatusLabel(tools: AgentToolPart[]): { text: string; tone: "muted" | "running" | "error" } {
  if (tools.some((tool) => tool.state === "running")) return { text: "进行中", tone: "running" };
  const failed = tools.filter((tool) => tool.ok === false).length;
  if (failed) return { text: `${failed} 失败`, tone: "error" };
  return { text: "已完成", tone: "muted" };
}

export function AgentToolGroup({ tools }: { tools: AgentToolPart[] }) {
  const status = groupStatusLabel(tools);
  return (
    <Collapsible className="group not-prose mb-2 w-full rounded-md border" data-agent-tool-group>
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-4 p-2.5">
        <span className="flex items-center gap-2">
          <WrenchIcon className="size-4 text-muted-foreground" />
          <span className="text-sm font-medium">工具调用 × {tools.length}</span>
          <span className={`text-xs ${status.tone === "error" ? "text-red-600" : "text-muted-foreground"} ${status.tone === "running" ? "animate-pulse" : ""}`}>{status.text}</span>
        </span>
        <ChevronDownIcon className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-1.5 p-2 pt-0">
        {tools.map((tool) => <AgentToolCard key={tool.callId} part={tool} compact />)}
      </CollapsibleContent>
    </Collapsible>
  );
}
