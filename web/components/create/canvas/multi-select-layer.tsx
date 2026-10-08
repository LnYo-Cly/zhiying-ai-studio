"use client";

import { useState, useSyncExternalStore } from "react";
import { Copy, Download, FolderPlus, LayoutGrid, Link2, LoaderCircle, Maximize2, MessageSquarePlus, Minimize2, Pencil, Play, Rows3, Ungroup } from "lucide-react";
import { isPileGroup, PILEABLE_KINDS, type NodeGroup, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { emitSelectionAlign, type SelectionAlignMode } from "@/lib/zhiying/selection-align";
import { emitContainerOp, isContainerNode } from "@/lib/zhiying/container-ops";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { emitPileSelection } from "../hooks/canvas-pile-actions";
import { PileStackCard } from "./pile-stack-card";
import { ContainerChromeLayer } from "./container-chrome";
import { getGroupDropTargetId, subscribeGroupDropTarget } from "./group-drop-target";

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

export function MultiSelectLayer({ nodes, busy = false, onArrange, onDuplicate, onGroup, onAddToChat, onSaveToAssets, onBatchDownload, onRunSelection, runnableCount = 0, onGroupDragStart }: {
  nodes: WorkflowNode[];
  busy?: boolean;
  onArrange: () => void;
  onDuplicate: () => void;
  onGroup: () => void;
  onAddToChat: () => void;
  onSaveToAssets?: () => void;
  onBatchDownload?: () => void;
  /** 打组运行：选中集合里可生成的媒体节点一键报价提交（§11.22.5）。 */
  onRunSelection?: () => void;
  /** 可运行节点数（有提示词且非生成中的图片/视频/音频）；0 时按钮置灰。 */
  runnableCount?: number;
  /** 拖选区矩形 = 整组移动（复用节点多选拖拽）。 */
  onGroupDragStart?: (event: React.PointerEvent<HTMLElement>) => void;
}) {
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
      <div className="absolute" style={{ left: bounds.centerX, top: `calc(${bounds.top}px - 12px * var(--canvas-inv-zoom, 1))`, width: 0, height: 0 }} data-multi-select-anchor>
        <div
          className="absolute left-0 top-0 flex h-[50px] w-[600px] max-w-none flex-nowrap items-center justify-center gap-2 whitespace-nowrap rounded-[12px] border-[0.8px] border-line bg-surface-toolbar px-2 shadow-[0_4px_10px_rgba(0,0,0,0.08)]"
          style={{ transform: "translate(-50%, -100%) scale(var(--canvas-inv-zoom, 1))", transformOrigin: "center bottom" }}
          role="toolbar"
          aria-label="多选操作"
          data-multi-select-toolbar
          onPointerDown={stop}
          onClick={stop}
          onDoubleClick={stop}
        >
          <ToolbarIconButton label="排列选中节点" onClick={onArrange}><Rows3 className="size-3.5" /></ToolbarIconButton>
          {/* 对齐/等距/行列网格（影策同款）：emit → 命令层一次快照落账。 */}
          <DropdownMenu>
            <DropdownMenuTrigger render={<ToolbarTextButton />}>
              <LayoutGrid className="size-3.5" />对齐
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="min-w-[148px]">
              {ALIGN_ITEMS.map((item) => (
                <DropdownMenuItem
                  key={item.mode}
                  disabled={Boolean(item.min && nodes.length < item.min)}
                  onClick={() => emitSelectionAlign(nodes.map((node) => node.id), item.mode)}
                >
                  {item.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <ToolbarTextButton onClick={handleDuplicate}><Copy className="size-3.5" />创建副本</ToolbarTextButton>
          {onRunSelection ? (
            <ToolbarTextButton disabled={busy || runnableCount === 0} onClick={onRunSelection} title={runnableCount ? `运行 ${runnableCount} 个可生成节点` : "选中节点无可运行的生成内容"}>
              {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
              运行{runnableCount ? ` ${runnableCount}` : ""}
            </ToolbarTextButton>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger render={<ToolbarTextButton />}>
              <Link2 className="size-3.5" />打组
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="min-w-[148px]">
              <DropdownMenuItem onClick={onGroup}>打组</DropdownMenuItem>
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
export type GroupAction = "collapse" | "expand" | "dissolve" | "rename";

// 多选对齐/等距/排布项（min：等距至少 3 个节点才有意义）。
const ALIGN_ITEMS: Array<{ mode: SelectionAlignMode; label: string; min?: number }> = [
  { mode: "left", label: "左对齐" },
  { mode: "centerX", label: "水平居中" },
  { mode: "right", label: "右对齐" },
  { mode: "top", label: "顶对齐" },
  { mode: "centerY", label: "垂直居中" },
  { mode: "bottom", label: "底对齐" },
  { mode: "distributeX", label: "水平等距", min: 3 },
  { mode: "distributeY", label: "垂直等距", min: 3 },
  { mode: "row", label: "排成一行" },
  { mode: "column", label: "排成一列" },
  { mode: "grid", label: "网格排列" },
];

export function GroupLayer({ groups, nodesById, onGroupFrameDragStart, onGroupAction }: { groups: NodeGroup[]; nodesById: Map<string, WorkflowNode>; onGroupFrameDragStart?: (nodeIds: WorkflowNodeId[], event: React.PointerEvent<HTMLElement>) => void; onGroupAction?: (groupId: string, action: GroupAction, title?: string) => void }) {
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
            : <CollapsedGroupCard key={group.id} group={group} memberCount={members.length} bounds={bounds} onGroupFrameDragStart={onGroupFrameDragStart} onGroupAction={onGroupAction} />;
        }
        const isDropTarget = dropTargetId === group.id;
        // 组框必须可命中：pointer-events-none 时点组内空白落到画布被判空白点击，
        // 组永远无法选中/拖动（此前「刚打完能拖」只是残留多选框）。
        // 成员节点渲染在其上，点击优先命中节点自身；露出的 10px 边圈与标题即组的手柄。
        return <div
          key={group.id}
          className={`absolute cursor-move rounded-[20px] border bg-surface-node/60 ${isDropTarget ? "border-line-strong" : "border-line-soft"}`}
          style={{ left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }}
          data-node-group={group.id}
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
            {group.title}
          </span>
        </div>;
      })}
      {chrome}
    </>
  );
}

// B9 折叠态：成员包围盒原位收为位移叠卡（两层偏移剪影 + N 个节点 pill），
// data-node-group 保留——整组拖动预览的 DOM 直写（writeGroupFrameOffsets）照常命中。
function CollapsedGroupCard({ group, memberCount, bounds, onGroupFrameDragStart, onGroupAction }: { group: NodeGroup; memberCount: number; bounds: { left: number; top: number }; onGroupFrameDragStart?: (nodeIds: WorkflowNodeId[], event: React.PointerEvent<HTMLElement>) => void; onGroupAction?: (groupId: string, action: GroupAction, title?: string) => void }) {
  const [renaming, setRenaming] = useState(false);
  const commitRename = (value: string) => { setRenaming(false); if (value.trim() && value.trim() !== group.title) onGroupAction?.(group.id, "rename", value); };
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();
  const actionButton = "grid size-6 shrink-0 place-items-center rounded-md text-ink-muted transition hover:bg-surface-hover hover:text-ink";
  return (
    <div
      className="absolute cursor-move"
      style={{ left: bounds.left, top: bounds.top }}
      data-node-group={group.id}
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
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink" onDoubleClick={(event) => { event.stopPropagation(); setRenaming(true); }} title="双击重命名">{group.title}</span>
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

const toolbarButtonClass = "flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-[13px] text-ink transition-[background-color,color,transform] duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong active:scale-[0.96]";

function ToolbarTextButton({ className = "", children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`${toolbarButtonClass} ${className}`} {...rest}>{children}</button>;
}

function ToolbarIconButton({ label, children, ...rest }: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} className={`grid size-8 place-items-center ${toolbarButtonClass.replace("text-ink", "text-ink-muted")}`} {...rest}>{children}</button>;
}
