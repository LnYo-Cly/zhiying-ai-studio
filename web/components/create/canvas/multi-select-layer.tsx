"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Copy, Download, FolderPlus, Link, Link2, ListOrdered, LoaderCircle, Maximize2, MessageSquarePlus, Minimize2, Pencil, Play, Quote, Rows3, Sparkles, Ungroup } from "lucide-react";
import { isPileGroup, nodeGroupKind, PILEABLE_KINDS, type NodeGroup, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { emitContainerOp, isContainerNode } from "@/lib/zhiying/container-ops";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { emitPileSelection } from "../hooks/canvas-pile-actions";
import { PileStackCard } from "./pile-stack-card";
import { ContainerChromeLayer } from "./container-chrome";
import { getGroupDropTargetId, subscribeGroupDropTarget } from "./group-drop-target";
import { MultiSelectAlignStrip } from "./multi-select-align-strip";
import { ToolbarIconButton, ToolbarTextButton } from "./multi-select-toolbar-buttons";

// 多选态三件套（LibTV §11.22.5）：选区包络虚线框 + 选区上方居中操作栏 + 分组底板。
// 全部渲染在画布世界层；操作栏用 scale(1/zoom) 反缩放保持屏幕可读，
// translate(-50%,-100%) 的百分比对未缩放盒解析、再以 center bottom 为原点缩放，
// 任意 zoom 下中心线与底边都精确贴住锚点（与 ComposerAnchor 同族做法）。

export function selectionBounds(nodes: WorkflowNode[], padding: number) {
  const left = Math.min(...nodes.map((node) => node.box.x)) - padding;
  const top = Math.min(...nodes.map((node) => node.box.y)) - padding;
  const right = Math.max(...nodes.map((node) => node.box.x + node.box.width)) + padding;
  const bottom = Math.max(...nodes.map((node) => node.box.y + node.box.height)) + padding;
  return { left, top, width: right - left, height: bottom - top, centerX: (left + right) / 2 };
}

/**
 * 操作栏水平 clamp：屏左/屏右各留 8px，
 * 返回世界坐标修正增量——调用方累加到锚点偏移上；0 = 当前位置正好放下。
 */
export function clampBarShift(rectLeft: number, rectWidth: number, viewportWidth: number, zoom: number): number {
  const safeZoom = zoom > 0 ? zoom : 1;
  // 视口过窄连栏都放不下时居中（P0-1 同款 narrow-center），避免左右回拉乒乓。
  if (rectWidth >= viewportWidth - 16) return (viewportWidth / 2 - (rectLeft + rectWidth / 2)) / safeZoom;
  if (rectLeft < 8) return (8 - rectLeft) / safeZoom;
  const overflow = rectLeft + rectWidth - (viewportWidth - 8);
  return overflow > 0 ? -overflow / safeZoom : 0;
}

export function MultiSelectLayer({ nodes, busy = false, onArrange, onDuplicate, onGroup, onGroupStoryboard, onGroupReference, onBatchConnect, onAddToChat, onSaveToAssets, onBatchDownload, onRunSelection, runnableCount = 0, onPromoteDrafts, promotableDraftCount = 0, onGroupDragStart, zoom, pan }: {
  nodes: WorkflowNode[];
  busy?: boolean;
  onArrange: () => void;
  onDuplicate: () => void;
  onGroup: () => void;
  /** K6：把选区建成分镜组（按位置派生镜头顺序）。 */
  onGroupStoryboard?: () => void;
  /** K6：把选区建成引用组（整组可连到下游）。 */
  onGroupReference?: () => void;
  /** K6：把选区批量连接到一个目标节点。 */
  onBatchConnect?: () => void;
  onAddToChat: () => void;
  onSaveToAssets?: () => void;
  onBatchDownload?: () => void;
  /** 打组运行：选中集合里可生成的媒体节点一键报价提交（§11.22.5）。 */
  onRunSelection?: () => void;
  /** 可运行节点数（有提示词且非生成中的图片/视频/音频）；0 时按钮置灰。 */
  runnableCount?: number;
  onPromoteDrafts?: () => void;
  promotableDraftCount?: number;
  /** 拖选区矩形 = 整组移动（复用节点多选拖拽）。 */
  onGroupDragStart?: (event: React.PointerEvent<HTMLElement>) => void;
  /** 视口 zoom/pan（P0-1 同族）：都给才做视口内 clamp，否则保持居中。 */
  zoom?: number;
  pan?: { x: number; y: number };
}) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar || nodes.length < 2 || zoom == null || pan == null || typeof window === "undefined") {
      setShift(0);
      return;
    }
    const update = () => {
      const rect = bar.getBoundingClientRect();
      setShift((prev) => {
        const delta = clampBarShift(rect.left, rect.width, window.innerWidth, zoom);
        return Math.abs(delta) < 0.01 ? prev : prev + delta;
      });
    };
    update();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    observer?.observe(bar);
    window.addEventListener("resize", update);
    return () => { observer?.disconnect(); window.removeEventListener("resize", update); };
  }, [nodes, zoom, pan]);
  if (nodes.length < 2) return null;
  const bounds = selectionBounds(nodes, 12);
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();
  // 选区含容器时复制走容器通道（连子节点与内部边）；普通选区维持既有副本链路。
  const handleDuplicate = () => {
    if (nodes.some(isContainerNode)) emitContainerOp({ action: "duplicate", nodeIds: nodes.map((node) => node.id) });
    else onDuplicate();
  };
  return (
    <>
      {/* 选区矩形必须可命中：pointer-events-none 时点框内空白会落到画布，
          被当成空白点击而清空选区；拖动则整组移动。 */}
      {/* U3 视觉区分：选区虚线无底（验收 #3/#4），与组框 solid+surface-node/60 不撞车。 */}
      <div
        className="absolute cursor-move rounded-lg border-[0.8px] border-dashed border-canvas-emphasis"
        style={{ left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }}
        data-multi-select-rect
        onPointerDown={(event) => { event.stopPropagation(); onGroupDragStart?.(event); }}
        onClick={stop}
      />
      <div className="absolute" style={{ left: bounds.centerX + shift, top: `calc(${bounds.top}px - 12px * var(--canvas-inv-zoom, 1))`, width: 0, height: 0 }} data-multi-select-anchor>
        <div
          ref={barRef}
          className="absolute left-0 top-0 flex h-[50px] w-max max-w-[1100px] flex-nowrap items-center justify-center gap-2 whitespace-nowrap rounded-[12px] border-[0.8px] border-line bg-surface-toolbar px-2 shadow-[0_4px_10px_rgba(0,0,0,0.08)]"
          style={{ transform: "translate(-50%, -100%) scale(var(--canvas-inv-zoom, 1))", transformOrigin: "center bottom" }}
          role="toolbar"
          aria-label="多选操作"
          data-multi-select-toolbar
          onPointerDown={stop}
          onClick={stop}
          onDoubleClick={stop}
        >
          {/* 已选数 pill。 */}
          <span
            data-multi-select-count
            className="shrink-0 rounded-full px-2.5 py-1.5 text-[11px] font-semibold tabular-nums"
            style={{ background: "color-mix(in oklch, var(--color-primary) 18%, transparent)", color: "var(--color-primary)" }}
          >
            已选 {nodes.length}
          </span>
          <ToolbarIconButton label="排列选中节点" onClick={onArrange}><Rows3 className="size-3.5" /></ToolbarIconButton>
          {onBatchConnect ? <ToolbarTextButton onClick={onBatchConnect} title="把其余选中节点连接到目标节点"><Link className="size-3.5" />批量连接</ToolbarTextButton> : null}
          {/* 对齐图标条：emit → 命令层一次快照落账。 */}
          <MultiSelectAlignStrip nodeIds={nodes.map((node) => node.id)} />
          <ToolbarTextButton onClick={handleDuplicate}><Copy className="size-3.5" />创建副本</ToolbarTextButton>
          {onRunSelection ? (
            <ToolbarTextButton disabled={busy || runnableCount === 0} onClick={onRunSelection} title={runnableCount ? `运行 ${runnableCount} 个可生成节点` : "选中节点无可运行的生成内容"}>
              {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
              运行{runnableCount ? ` ${runnableCount}` : ""}
            </ToolbarTextButton>
          ) : null}
          {onPromoteDrafts && promotableDraftCount > 0 ? <ToolbarTextButton disabled={busy} onClick={onPromoteDrafts} title={`将 ${promotableDraftCount} 个草稿视频一键升级为正片（原草稿保留）`} data-batch-promote-drafts><Sparkles className="size-3.5 text-accent-warning" />升正片 {promotableDraftCount}</ToolbarTextButton> : null}
          <DropdownMenu>
            <DropdownMenuTrigger render={<ToolbarTextButton />}>
              <Link2 className="size-3.5" />打组
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="min-w-[168px]">
              <DropdownMenuItem onClick={onGroup}>打组</DropdownMenuItem>
              {onGroupStoryboard ? <DropdownMenuItem onClick={onGroupStoryboard}><ListOrdered className="size-3.5" />创建分镜组</DropdownMenuItem> : null}
              {onGroupReference ? <DropdownMenuItem onClick={onGroupReference}><Quote className="size-3.5" />创建引用组</DropdownMenuItem> : null}
              {/* G2 ③ 堆叠：≥2 个结果/媒体节点收进一个 pile 折叠组（≤50，点卡开画廊）。 */}
              <DropdownMenuItem
                disabled={nodes.filter((node) => PILEABLE_KINDS.has(node.kind)).length < 2}
                onClick={() => emitPileSelection(nodes.map((node) => node.id))}
              >
                堆叠
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <ToolbarTextButton onClick={onAddToChat}><MessageSquarePlus className="size-3.5" />添加到Chat</ToolbarTextButton>
          {onSaveToAssets ? <ToolbarTextButton disabled={busy} onClick={onSaveToAssets}>{busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <FolderPlus className="size-3.5" />}保存到资产</ToolbarTextButton> : null}
          {onBatchDownload ? <ToolbarIconButton label="批量下载" disabled={busy} onClick={onBatchDownload}><Download className="size-3.5" /></ToolbarIconButton> : null}
        </div>
      </div>
    </>
  );
}

// 分组底板（§11.8 预设分组样式）：成员包围盒 + 10px 内衬，白 10% 圆角 20px + 组名。
// drop-target 高亮（P2 U1）：拖拽预览期被拖节点中心点悬停其上 → 边线提亮 line-strong
// + 内衬 canvas-emphasis/6 亮起；组永远 solid，不与选区虚线撞车。
export type GroupAction = "collapse" | "expand" | "dissolve" | "rename" | "connect";

export function GroupLayer({ groups, nodesById, selectedNodeId, onGroupFrameDragStart, onGroupAction }: { groups: NodeGroup[]; nodesById: Map<string, WorkflowNode>; selectedNodeId?: WorkflowNodeId | null; onGroupFrameDragStart?: (nodeIds: WorkflowNodeId[], event: React.PointerEvent<HTMLElement>) => void; onGroupAction?: (groupId: string, action: GroupAction, title?: string) => void }) {
  const dropTargetId = useSyncExternalStore(subscribeGroupDropTarget, getGroupDropTargetId, () => null);
  // 容器铬件与组无关——无组时也要渲染（折叠卡/把手交互）。
  const chrome = <ContainerChromeLayer nodesById={nodesById} onContainerDragStart={onGroupFrameDragStart} />;
  if (!groups.length) return chrome;
  return (
    <>
      {groups.map((group) => {
        const members = group.nodeIds.map((id) => nodesById.get(id)).filter((node): node is WorkflowNode => Boolean(node));
        if (members.length < 1) return null;
        const bounds = selectionBounds(members, 10);
        if (group.collapsed) {
          // G2 ③：kind:"pile" 折叠组走堆叠卡（点开画廊），普通折叠组维持位移叠卡。
          return isPileGroup(group)
            ? <PileStackCard key={group.id} group={group} members={members} bounds={bounds} onGroupFrameDragStart={onGroupFrameDragStart} onGroupAction={onGroupAction} />
            : <CollapsedGroupCard key={group.id} group={group} memberCount={members.length} bounds={bounds} selectedNodeId={selectedNodeId} onGroupFrameDragStart={onGroupFrameDragStart} onGroupAction={onGroupAction} />;
        }
        const isDropTarget = dropTargetId === group.id;
        const kind = nodeGroupKind(group);
        const connectable = kind === "reference" && Boolean(selectedNodeId) && !group.nodeIds.includes(selectedNodeId!);
        // 组框必须可命中：pointer-events-none 时点组内空白落到画布被判空白点击，
        // 组永远无法选中/拖动（此前「刚打完能拖」只是残留多选框）。
        // 成员节点渲染在其上，点击优先命中节点自身；露出的 10px 边圈与标题即组的手柄。
        return <div
          key={group.id}
          className={`absolute cursor-move rounded-[20px] border bg-surface-node/60 ${isDropTarget ? "border-line-strong" : kind === "storyboard" ? "border-canvas-emphasis/45" : kind === "reference" ? "border-primary/35" : "border-line-soft"}`}
          style={{ left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }}
          data-node-group={group.id}
          data-group-kind={kind}
          data-group-drop-target={isDropTarget || undefined}
          onPointerDown={(event) => onGroupFrameDragStart?.(group.nodeIds, event)}
          onClick={(event) => event.stopPropagation()}
        >
          {isDropTarget ? <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[20px] bg-canvas-emphasis/[0.06]" /> : null}
          <span
            className="absolute -top-0.5 left-3 flex -translate-y-full cursor-move items-center gap-1 whitespace-nowrap rounded-t-md border border-b-0 border-line-soft bg-surface-node/60 px-1.5 text-xs text-ink-muted"
            onDoubleClick={(event) => { event.stopPropagation(); onGroupAction?.(group.id, "collapse"); }}
            title="双击折叠分组"
          >
            <button
              type="button"
              className="grid size-4 place-items-center rounded-sm text-ink-muted hover:bg-surface-hover hover:text-ink"
              aria-label="折叠分组"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => { event.stopPropagation(); onGroupAction?.(group.id, "collapse"); }}
            >
              <Minimize2 className="size-3" />
            </button>
            <GroupIdentity group={group} />
            {group.title}
            {kind === "reference" ? (
              <button
                type="button"
                data-group-connect
                className="flex h-4 items-center gap-0.5 rounded-sm px-1 text-[10px] text-ink-muted transition hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                title={connectable ? "把整组连接到当前选中的下游节点" : "先选中一个组外下游节点"}
                disabled={!connectable}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => { event.stopPropagation(); onGroupAction?.(group.id, "connect"); }}
              >
                <Link className="size-2.5" />连接
              </button>
            ) : null}
          </span>
        </div>;
      })}
      {chrome}
    </>
  );
}

/** K6 组语义标识：分镜组显示镜头序号，引用组显示「引用」；普通组不渲染。 */
function GroupIdentity({ group }: { group: NodeGroup }) {
  const kind = nodeGroupKind(group);
  if (kind === "storyboard") {
    const order = group.order?.length ? group.order : group.nodeIds;
    return (
      <>
        <span data-group-kind-badge className="rounded-sm bg-canvas-emphasis/15 px-1 text-[10px] font-medium text-canvas-emphasis">分镜</span>
        {order.slice(0, 4).map((id, index) => (
          <span key={`${id}-${index}`} data-group-order className="text-[10px] tabular-nums text-ink-muted">镜 {index + 1}</span>
        ))}
        {order.length > 4 ? <span className="text-[10px] text-ink-floor">+{order.length - 4}</span> : null}
      </>
    );
  }
  if (kind === "reference") {
    return <span data-group-kind-badge className="rounded-sm bg-primary/15 px-1 text-[10px] font-medium text-primary">引用</span>;
  }
  return null;
}

// B9 折叠态：成员包围盒原位收为位移叠卡（两层偏移剪影 + N 个节点 pill），
// data-node-group 保留——整组拖动预览的 DOM 直写（writeGroupFrameOffsets）照常命中。
function CollapsedGroupCard({ group, memberCount, bounds, selectedNodeId, onGroupFrameDragStart, onGroupAction }: { group: NodeGroup; memberCount: number; bounds: { left: number; top: number }; selectedNodeId?: WorkflowNodeId | null; onGroupFrameDragStart?: (nodeIds: WorkflowNodeId[], event: React.PointerEvent<HTMLElement>) => void; onGroupAction?: (groupId: string, action: GroupAction, title?: string) => void }) {
  const [renaming, setRenaming] = useState(false);
  const commitRename = (value: string) => { setRenaming(false); if (value.trim() && value.trim() !== group.title) onGroupAction?.(group.id, "rename", value); };
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();
  const actionButton = "grid size-6 shrink-0 place-items-center rounded-md text-ink-muted transition hover:bg-surface-hover hover:text-ink";
  const kind = nodeGroupKind(group);
  const connectable = kind === "reference" && Boolean(selectedNodeId) && !group.nodeIds.includes(selectedNodeId!);
  return (
    <div
      className="absolute cursor-move"
      style={{ left: bounds.left, top: bounds.top }}
      data-node-group={group.id}
      data-group-kind={kind}
      onPointerDown={(event) => onGroupFrameDragStart?.(group.nodeIds, event)}
      onClick={stop}
      onDoubleClick={stop}
    >
      <div aria-hidden="true" className="absolute inset-0 translate-x-3 translate-y-3 rounded-[16px] border border-line-soft bg-surface-node/40" />
      <div aria-hidden="true" className="absolute inset-0 translate-x-1.5 translate-y-1.5 rounded-[16px] border border-line-soft bg-surface-node/70" />
      <div className="relative w-[220px] rounded-[16px] border border-line bg-surface-node p-3 shadow-card">
        <div className="flex items-center gap-1.5">
          {renaming ? (
            <input
              autoFocus
              defaultValue={group.title}
              className="h-6 min-w-0 flex-1 rounded-md border border-line bg-surface-app px-1.5 text-xs text-ink outline-none"
              onPointerDown={stop}
              onClick={stop}
              onBlur={(event) => commitRename(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") commitRename((event.target as HTMLInputElement).value); if (event.key === "Escape") setRenaming(false); }}
            />
          ) : (
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink" onDoubleClick={(event) => { event.stopPropagation(); setRenaming(true); }} title="双击重命名">
              <GroupIdentity group={group} /> {group.title}
            </span>
          )}
          <span className="shrink-0 rounded-full bg-ink/10 px-1.5 py-0.5 text-[10px] text-ink-muted">{memberCount} 个节点</span>
        </div>
        <div className="mt-2 flex items-center gap-1">
          <button
            type="button"
            className="flex h-6 items-center gap-1 rounded-md bg-ink/10 px-2 text-[11px] text-ink transition hover:bg-ink/15"
            onPointerDown={stop}
            onClick={(event) => { event.stopPropagation(); onGroupAction?.(group.id, "expand"); }}
          >
            <Maximize2 className="size-3" />展开
          </button>
          {kind === "reference" ? (
            <button
              type="button"
              data-group-connect
              className="flex h-6 items-center gap-1 rounded-md bg-ink/10 px-2 text-[11px] text-ink transition hover:bg-ink/15 disabled:cursor-not-allowed disabled:opacity-40"
              title={connectable ? "把整组连接到当前选中的下游节点" : "先选中一个组外下游节点"}
              disabled={!connectable}
              onPointerDown={stop}
              onClick={(event) => { event.stopPropagation(); onGroupAction?.(group.id, "connect"); }}
            >
              <Link className="size-3" />连接
            </button>
          ) : null}
          <button type="button" aria-label="重命名分组" title="重命名分组" className={actionButton} onPointerDown={stop} onClick={(event) => { event.stopPropagation(); setRenaming(true); }}>
            <Pencil className="size-3" />
          </button>
          <button type="button" aria-label="解散分组" title="解散分组（节点保留）" className={actionButton} onPointerDown={stop} onClick={(event) => { event.stopPropagation(); onGroupAction?.(group.id, "dissolve"); }}>
            <Ungroup className="size-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
