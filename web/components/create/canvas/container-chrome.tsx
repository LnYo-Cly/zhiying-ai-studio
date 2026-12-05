"use client";

import { Maximize2, Minimize2, Move } from "lucide-react";
import type { WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import {
  containerChildIds,
  containerDescendantIds,
  emitContainerOp,
  isContainerCollapsed,
  isContainerNode,
} from "@/lib/zhiying/container-ops";

/**
 * 容器（frame 背板/文件夹）画布铬件——渲染在 GroupLayer 同层（世界坐标系内）：
 * - 展开容器：右上角悬浮操作条（拖动把手 + 子节点数 + 折叠钮）。只盖容器顶角，
 *   容器内子节点保持完整交互；把手拖动 = 容器+全部后代整组移动。
 * - 折叠容器：整卡覆盖（拦截卡体单拖，整卡拖动即整体移动），展开钮 + N 项计数。
 *   data-container-card（不用 data-node-card——避免与真卡抢拖拽 DOM 直写命中）+
 *   data-node-id 让右键菜单把覆盖层认成容器节点本身。
 * 折叠/展开与复制走 zhiying:canvas-container-op 事件桥（命令层推撤销快照）。
 */
export function ContainerChromeLayer({ nodesById, onContainerDragStart }: {
  nodesById: Map<string, WorkflowNode>;
  onContainerDragStart?: (nodeIds: WorkflowNodeId[], event: React.PointerEvent<HTMLElement>) => void;
}) {
  const nodes = [...nodesById.values()];
  const containers = nodes.filter(isContainerNode);
  if (!containers.length) return null;
  const dragSet = (node: WorkflowNode) => [node.id, ...containerDescendantIds(nodes, node.id)];
  return (
    <>
      {containers.map((node) => {
        const childCount = containerChildIds(nodes, node.id).length;
        return isContainerCollapsed(node)
          ? <CollapsedContainerCard key={node.id} node={node} childCount={childCount} onDragStart={(event) => onContainerDragStart?.(dragSet(node), event)} />
          : <ExpandedContainerChip key={node.id} node={node} childCount={childCount} onDragStart={(event) => onContainerDragStart?.(dragSet(node), event)} />;
      })}
    </>
  );
}

// 展开容器：顶角操作条（把手拖动整组、折叠钮）。pointer-events 只开给条本身，
// 容器其余区域与子节点照常走节点卡交互。
function ExpandedContainerChip({ node, childCount, onDragStart }: { node: WorkflowNode; childCount: number; onDragStart: (event: React.PointerEvent<HTMLElement>) => void }) {
  return (
    <div
      className="pointer-events-none absolute z-10 flex justify-end p-1.5"
      style={{ left: node.box.x, top: node.box.y, width: node.box.width }}
      data-container-chrome={node.id}
    >
      <div className="pointer-events-auto flex items-center gap-0.5 rounded-lg border border-line-soft bg-surface-node/95 px-1 shadow-sm backdrop-blur-sm">
        <button
          type="button"
          className="grid size-5 cursor-move place-items-center rounded-sm text-ink-muted hover:bg-surface-hover hover:text-ink"
          aria-label={`拖动容器 ${node.title}`}
          title="拖动容器（含全部成员）"
          onPointerDown={onDragStart}
        >
          <Move className="size-3" />
        </button>
        {childCount ? <span className="px-0.5 text-[11px] leading-4 tabular-nums text-ink-muted">{childCount} 项</span> : null}
        <button
          type="button"
          className="grid size-5 place-items-center rounded-sm text-ink-muted hover:bg-surface-hover hover:text-ink"
          aria-label={`折叠容器 ${node.title}`}
          title="折叠容器"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => { event.stopPropagation(); emitContainerOp({ action: "collapse", nodeIds: [node.id] }); }}
        >
          <Minimize2 className="size-3" />
        </button>
      </div>
    </div>
  );
}

// 折叠容器：覆盖整卡的可拖动面（折叠卡 = 单一对象），含展开钮与成员计数。
function CollapsedContainerCard({ node, childCount, onDragStart }: { node: WorkflowNode; childCount: number; onDragStart: (event: React.PointerEvent<HTMLElement>) => void }) {
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();
  return (
    <div
      className="absolute z-10 cursor-move"
      style={{ left: node.box.x, top: node.box.y, width: node.box.width, height: node.box.height }}
      data-container-card
      data-node-id={node.id}
      data-container-collapsed={node.id}
      onPointerDown={onDragStart}
      onClick={stop}
      onDoubleClick={stop}
    >
      <div className="flex h-full flex-col justify-between rounded-[12px] border border-line bg-surface-node p-2.5 shadow-card">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink">{node.title}</span>
          <span className="shrink-0 rounded-full bg-ink/10 px-1.5 py-0.5 text-[11px] tabular-nums text-ink-muted">{childCount} 项</span>
        </div>
        <button
          type="button"
          className="flex h-6 w-fit items-center gap-1 rounded-lg bg-ink/10 px-2 text-[11px] text-ink transition hover:bg-ink/15"
          onPointerDown={stop}
          onClick={(event) => { event.stopPropagation(); emitContainerOp({ action: "expand", nodeIds: [node.id] }); }}
        >
          <Maximize2 className="size-3" />展开
        </button>
      </div>
    </div>
  );
}
