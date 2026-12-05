"use client";

import type React from "react";
import type { WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { nodeKindMeta } from "./canvas-types";
import { isInteractiveElement } from "./canvas-utils";

/**
 * 退役节点兜底卡（dec_06BF21DB6CA48D58A56DE7D3B0）：旧文档中的 shot /
 * frame-analysis 渲染为「已停用」卡——可见、可选中、可删除、可拖位；无端口
 * （nodeHasPort 白名单拦截）、无双击编辑、无内容工具条。删除走画布既有的
 * 选中→Delete/右键链路，卡片本身不挂额外操作。
 */
export function RetiredNodeCard({
  node,
  selected,
  onSelect,
  onDragStart,
}: {
  node: WorkflowNode;
  selected: boolean;
  onSelect: (nodeId: WorkflowNodeId, additive?: boolean) => void;
  onDragStart: (nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLElement>) => void;
}) {
  const meta = nodeKindMeta[node.kind];
  return (
    <div
      className="group/node select-none"
      style={{ position: "absolute", left: 0, top: 0, width: node.box.width, height: node.box.height, transform: `translate3d(${node.box.x}px, ${node.box.y}px, 0)` }}
      data-node-card
      data-node-id={node.id} data-selected={selected} data-node-retired
      onPointerDown={(event) => onDragStart(node.id, event)}
      onClick={(event) => { if (!isInteractiveElement(event.target)) onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey); }}
    >
      <div className="absolute left-0 overflow-visible" style={{ top: -24, width: node.box.width }} data-node-title aria-label={`节点标题 ${node.title}`}>
        <div
          className="flex items-center gap-1 px-0.5"
          style={{ transform: "scale(var(--canvas-inv-zoom, 1))", transformOrigin: "left center", whiteSpace: "nowrap", maxWidth: `calc(${Math.round(node.box.width)}px * var(--canvas-zoom, 1))` }}
        >
          <meta.icon className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="truncate text-xs text-ink-muted/80">{node.title}</span>
        </div>
      </div>
      <article
        className={`relative overflow-hidden rounded-[12px] border transition-colors duration-150 ${selected ? "z-30 border-canvas-emphasis" : "z-10 border-line hover:border-line-strong"}`}
        style={{ width: node.box.width, height: node.box.height, background: "var(--canvas-node-fill)", boxShadow: selected ? "var(--canvas-node-active-shadow)" : "var(--canvas-node-shadow)" }}
        role="group"
        tabIndex={0}
        aria-label={`${node.title}（已停用节点）`}
        data-node-retired-body
        onClick={(e) => { if (!(e.target as HTMLElement).closest("button,input,textarea")) onSelect(node.id); }}
        onKeyDown={(e) => {
          if (isInteractiveElement(e.target)) return;
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(node.id); }
        }}
      >
        <div className="flex size-full flex-col items-center justify-center gap-2 bg-transparent px-5 py-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-line-soft/70 bg-surface-hover/40 text-ink-floor"><meta.icon className="size-5" strokeWidth={1.6} aria-hidden="true" /></span>
          <p className="text-center text-xs leading-5 text-ink-muted">已停用节点</p>
          <p className="text-center text-[11px] leading-4 text-ink-floor">该类型已下线，可删除</p>
        </div>
      </article>
    </div>
  );
}
