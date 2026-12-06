"use client";

// Y3-PR2：上下文压缩分隔条。它不是对话消息，而是会话流里的一条分隔线：
// 成功时「已压缩 N 条历史，保留最近 M 条」，点击展开摘要；失败时只给一条轻提示。
// 契约 §3.4：不弹模态、不要求用户确认——压缩是自动行为，打断创作流成本更高。

import { ChevronDownIcon, HistoryIcon } from "lucide-react";
import { useState } from "react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { AgentMessagePart } from "@/lib/zhiying/studio-agent/types";
import { cn } from "@/lib/utils";

type CompactionPart = Extract<AgentMessagePart, { type: "compaction" }>;

export function AgentCompactionDivider({ part }: { part: CompactionPart }) {
  const [open, setOpen] = useState(false);

  if (part.failed) {
    return (
      <div
        role="status"
        data-compaction="failed"
        className="flex items-center gap-2 py-2 text-[11px] text-accent-warning"
        title={part.reason}
      >
        <span className="h-px flex-1 bg-border" />
        <span>本轮上下文过长，自动压缩未成功，建议新建会话</span>
        <span className="h-px flex-1 bg-border" />
      </div>
    );
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="py-2" data-compaction="done">
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        <CollapsibleTrigger className="flex items-center gap-1 rounded-full border px-2 py-0.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong">
          <HistoryIcon className="size-3" />
          <span>
            已压缩 {part.summarizedItems} 条历史，保留最近 {part.keptItems} 条
          </span>
          <ChevronDownIcon className={cn("size-3 transition-transform", open && "rotate-180")} />
        </CollapsibleTrigger>
        <span className="h-px flex-1 bg-border" />
      </div>
      <CollapsibleContent className="mt-2 rounded-md border bg-muted/40 p-2 text-[11px] leading-5 text-muted-foreground whitespace-pre-wrap">
        {part.summary}
      </CollapsibleContent>
    </Collapsible>
  );
}
