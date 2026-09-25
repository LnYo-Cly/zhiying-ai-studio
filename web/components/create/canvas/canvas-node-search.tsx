"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import type { WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { nodeKindMeta } from "./canvas-types";

export type CanvasNodeSearchProps = {
  nodes: WorkflowNode[];
  /** Enter/点选：定位 + 聚焦 + 高亮（由宿主编排 locateNode/highlightedNodeIds）。 */
  onLocate: (nodeId: WorkflowNodeId) => void;
};

/**
 * G5：Ctrl/Cmd+F 节点搜索浮层。
 * 快捷键在组件内自挂 window keydown（不动 use-canvas-keyboard 的 Escape 级联）；
 * 宿主只在 workflow 视图挂载，其它视图不响应。
 */
export function CanvasNodeSearch({ nodes, onLocate }: CanvasNodeSearchProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== "f") return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const results = useMemo(() => matchCanvasNodes(nodes, query), [nodes, query]);
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);
  const locate = useCallback((nodeId: WorkflowNodeId) => {
    close();
    onLocate(nodeId);
  }, [close, onLocate]);

  if (!open) return null;
  return (
    <div className="absolute left-1/2 top-14 z-50 w-[min(92vw,420px)] -translate-x-1/2" data-canvas-node-search>
      <Command
        shouldFilter={false}
        className="rounded-2xl border border-line-soft bg-surface-panel/95 p-1.5 text-ink shadow-pop backdrop-blur-xl"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            // 关搜索即止——不放进 window 的 Escape 级联（避免顺带清选区/菜单）。
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
      >
        <div className="flex items-start gap-1 pr-1">
          <div className="min-w-0 flex-1">
            <CommandInput value={query} onValueChange={setQuery} placeholder="搜索节点标题 / 提示词 / 文本" autoFocus />
          </div>
          <button
            type="button"
            aria-label="关闭搜索"
            onClick={close}
            className="mt-1.5 flex size-6 shrink-0 items-center justify-center rounded-md text-ink-floor transition hover:bg-surface-hover hover:text-ink"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <CommandList className="mt-1 max-h-64">
          {results.length === 0 ? <CommandEmpty className="text-xs text-ink-floor">没有匹配的节点</CommandEmpty> : null}
          {results.map((node) => {
            const meta = nodeKindMeta[node.kind as keyof typeof nodeKindMeta];
            const Icon = meta?.icon;
            return (
              <CommandItem
                key={node.id}
                value={node.id}
                onSelect={() => locate(node.id)}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-ink-soft data-[selected=true]:bg-surface-hover data-[selected=true]:text-ink"
              >
                {Icon ? <Icon className="size-3.5 shrink-0 text-ink-floor" aria-hidden="true" /> : null}
                <span className="min-w-0 flex-1 truncate">{node.title || "未命名节点"}</span>
                <span className="shrink-0 rounded bg-surface-hover px-1 py-0.5 text-[10px] text-ink-muted">{meta?.label ?? node.kind}</span>
              </CommandItem>
            );
          })}
        </CommandList>
      </Command>
    </div>
  );
}

/** 标题 + content.prompt + 文本 body 三字段小写包含匹配；空查询返回全量。 */
export function matchCanvasNodes(nodes: WorkflowNode[], query: string): WorkflowNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  return nodes.filter((node) => nodeSearchText(node).includes(q));
}

function nodeSearchText(node: WorkflowNode): string {
  const parts: string[] = [node.title ?? ""];
  const content = node.content;
  if (content && "prompt" in content && typeof content.prompt === "string") parts.push(content.prompt);
  if (content && content.kind === "text" && typeof content.body === "string") parts.push(content.body);
  return parts.join("\n").toLowerCase();
}
