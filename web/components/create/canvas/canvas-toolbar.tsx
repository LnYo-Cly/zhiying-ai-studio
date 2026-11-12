"use client";

import { Settings2, Trash2 } from "lucide-react";
import type { RefObject } from "react";
import { useState } from "react";
import type { CanvasAppearance } from "../hooks/use-canvas-appearance";
import { useToolbarPrefs } from "../hooks/use-toolbar-prefs";

import type { WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { CanvasActiveTaskPanel } from "./canvas-active-task-panel";
import { Divider, Tip, ToolbarItems } from "./canvas-toolbar-items";
import { DockMagnifyBar, DockMagnifyItem } from "./dock-magnify";
import { ToolbarSettingsDialog } from "./toolbar-settings-dialog";

type MiniMapProjection = {
  worldLeft: number;
  worldTop: number;
  worldWidth: number;
  worldHeight: number;
  maskPath: string;
};

export type CanvasToolbarProps = {
  visibleNodes: WorkflowNode[];
  selectedNodeId: string | null;
  miniMapOpen: boolean;
  zoomMenuOpen: boolean;
  panel: null | "shortcuts" | "history";
  hideEdges: boolean;
  gridSnap: boolean;
  moveToolActive: boolean;
  zoom: number;
  zoomInputValue: string;
  onZoomStep: (direction: number) => void;
  onFitCanvas: () => void;
  miniMapWidth: number;
  miniMapHeight: number;
  projection: MiniMapProjection;
  miniMapSvgRef: RefObject<SVGSVGElement | null>;
  miniMapMaskRef: RefObject<SVGPathElement | null>;
  miniMapDraggingRef: RefObject<boolean | null>;
  statusLine: string;
  bannerAction: null | { kind: "redo"; label: string };
  showStatusLine: boolean;
  /** 整理画布确认段（LibTV §20.1）：还原/保留 + 10s 默认保留；内联在主工具条里，不再独立浮层。 */
  organizeConfirm: { open: boolean; onRestore: () => void; onKeep: () => void };

  onOrganize: () => void;
  onToggleMiniMap: () => void;
  onToggleHideEdges: () => void;
  onToggleGridSnap: () => void;
  onToggleZoomMenu: () => void;
  onZoomInputChange: (value: string) => void;
  onCommitZoomInput: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  onSetZoomPreset: (zoom: number) => void;
  onOpenAdd: React.MouseEventHandler<HTMLButtonElement>;
  onToggleMoveTool: () => void;
  onOpenAssets: () => void;
  onOpenPanel: (panel: "shortcuts" | "history") => void;
  onShowTutorial: () => void;
  onClosePanel: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** 有选中集时 dock 出删除钮（规格 C1）；无选中隐藏。 */
  hasSelection: boolean;
  onDeleteSelected: () => void;
  /** 画布外观（canvas.best 对齐）：主题模式 + 网格样式。 */
  appearance: CanvasAppearance;
  onAppearanceChange: (patch: Partial<CanvasAppearance>) => void;
  onMiniMapPointerDown: React.PointerEventHandler<HTMLButtonElement>;
  onMiniMapPointerMove: React.PointerEventHandler<HTMLButtonElement>;
  onMiniMapPointerUp: React.PointerEventHandler<HTMLButtonElement>;
  /** 进行中任务面板：本画布工作流 + 开合态 + 既有 locateNode。 */
  workflow: WorkflowDocument;
  tasksOpen: boolean;
  onTasksOpenChange: (open: boolean) => void;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
};

export function CanvasToolbar(props: CanvasToolbarProps) {
  // 壳自身只用小地图/条件段/删除选中；13 工具经 props 整体透传 ToolbarItems。
  const {
    visibleNodes,
    selectedNodeId,
    miniMapOpen,
    miniMapWidth,
    miniMapHeight,
    projection,
    miniMapSvgRef,
    miniMapMaskRef,
    miniMapDraggingRef,
    statusLine,
    bannerAction,
    showStatusLine,
    organizeConfirm,
    onRedo,
    hasSelection,
    onDeleteSelected,
    onMiniMapPointerDown,
    onMiniMapPointerMove,
    onMiniMapPointerUp,
  } = props;
  const { order, hidden, setOrder, setHidden, resetPrefs } = useToolbarPrefs();
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <>
      {miniMapOpen ? (
        <div className="absolute bottom-[68px] left-1/2 z-30 -translate-x-1/2 overflow-hidden rounded-xl border border-line bg-surface-toolbar p-0 text-ink-soft shadow-card" style={{ width: miniMapWidth, height: miniMapHeight }} aria-label="画布小地图">
          <button type="button" className={`absolute inset-0 touch-none overflow-hidden p-0 text-left ${miniMapDraggingRef.current ? "cursor-grabbing" : "cursor-crosshair"}`} aria-label="在小地图中定位画布" onPointerDown={onMiniMapPointerDown} onPointerMove={onMiniMapPointerMove} onPointerUp={onMiniMapPointerUp} onPointerCancel={onMiniMapPointerUp}>
            <svg ref={miniMapSvgRef} width={miniMapWidth} height={miniMapHeight} viewBox={`${projection.worldLeft} ${projection.worldTop} ${projection.worldWidth} ${projection.worldHeight}`} preserveAspectRatio="none" style={{ display: "block", userSelect: "none", pointerEvents: "none" }}>
              {visibleNodes.map((node) => <rect key={node.id} className="react-flow__minimap-node" x={node.box.x} y={node.box.y} width={node.box.width} height={node.box.height} rx={2} ry={2} fill={selectedNodeId === node.id ? "var(--color-canvas-emphasis)" : "var(--color-ink-muted)"} shapeRendering="crispEdges" />)}
              <path ref={miniMapMaskRef} className="react-flow__minimap-mask" d={projection.maskPath} fill="color-mix(in srgb, var(--color-ink) 5%, transparent)" fillRule="evenodd" pointerEvents="none" />
            </svg>
          </button>
        </div>
      ) : null}

      <DockMagnifyBar ariaLabel="画布工具" className="absolute bottom-4 left-1/2 z-20 flex h-[50px] max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-[12px] border border-line-soft bg-surface-toolbar/95 p-1 shadow-card backdrop-blur-xl">
        {organizeConfirm.open ? (
          <>
            <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2 text-[11px] font-semibold text-ink-soft" data-organize-confirm>
              是否保留此次整理结果？
              <button type="button" className="rounded-md border border-line-strong bg-surface-app px-2 py-1 text-ink-soft transition hover:bg-surface-hover" onClick={organizeConfirm.onRestore} data-organize-restore>还原</button>
              <button type="button" className="rounded-md bg-primary px-2 py-1 text-primary-foreground transition hover:opacity-90" onClick={organizeConfirm.onKeep} data-organize-keep>保留</button>
            </span>
            <Divider />
          </>
        ) : showStatusLine ? (
          <>
            <span className="flex min-w-0 items-center gap-2 px-2 text-[11px] font-semibold text-ink-muted" role="status" aria-live="polite">
              <span className="max-w-[220px] truncate">{statusLine}</span>
              {bannerAction ? <button type="button" onClick={onRedo} className="shrink-0 rounded bg-surface-hover px-2 py-0.5 text-[10px] font-bold text-ink transition hover:bg-line-soft" data-banner-redo>{bannerAction.label}</button> : null}
            </span>
            <Divider />
          </>
        ) : null}
        <ToolbarItems toolbarProps={props} order={order} hidden={hidden} />
        <Divider />
        <DockMagnifyItem id="tasks">
          <CanvasActiveTaskPanel workflow={props.workflow} open={props.tasksOpen} onOpenChange={props.onTasksOpenChange} onLocateNode={props.onLocateNode} />
        </DockMagnifyItem>
        {hasSelection ? <DockMagnifyItem id="delete-selected"><Tip label="删除选中 Delete"><button type="button" className="grid size-full place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover hover:text-accent-danger" onClick={onDeleteSelected} aria-label="删除选中"><Trash2 className="size-4" /></button></Tip></DockMagnifyItem> : null}
        <Divider />
        <DockMagnifyItem id="settings"><Tip label="工具栏设置"><button type="button" className="grid size-full place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" onClick={() => setSettingsOpen(true)} aria-label="工具栏设置"><Settings2 className="size-4" /></button></Tip></DockMagnifyItem>
      </DockMagnifyBar>
      <ToolbarSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} order={order} hidden={hidden} onOrderChange={setOrder} onHiddenChange={setHidden} onReset={resetPrefs} />
    </>
  );
}
