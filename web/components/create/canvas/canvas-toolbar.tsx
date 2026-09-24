"use client";

import {
  Check,
  ChevronUp,
  EyeOff,
  FolderArchive,
  GraduationCap,
  Grid3X3,
  Hand,
  History,
  Keyboard,
  Map as MapIcon,
  Maximize2,
  Moon,
  Palette,
  Plus,
  Sun,
  Trash2,
  Users,
  ZoomIn,
  ZoomOut, Minus } from "lucide-react";
import type { ReactElement, RefObject } from "react";
import type { CanvasAppearance } from "../hooks/use-canvas-appearance";

import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  CANVAS_ZOOM_PRESETS,
} from "./canvas-types";
import { CharacterLibraryModal } from "./character-library-modal";
import { CanvasOrganizeConfirm } from "./canvas-organize-confirm";
import { dispatchCharacterLibraryApply } from "./canvas-menu-resource";

// 工具栏悬浮提示：Tooltip 走 body portal，吃不到画布暗色作用域，需显式暗色配色。
/** 工具组分隔：dock 内的轻竖线（LibTV 工具栏分组惯例）。 */
function Divider() {
  return <span aria-hidden="true" className="mx-0.5 block h-5 w-px shrink-0 bg-line" />;
}

function Tip({ label, children }: { label: string; children: ReactElement }) {
  return <Tooltip><TooltipTrigger render={children} /><TooltipContent side="top" className="border border-line-strong bg-surface-hover text-ink-bright">{label}</TooltipContent></Tooltip>;
}

type MiniMapProjection = {
  worldLeft: number;
  worldTop: number;
  worldWidth: number;
  worldHeight: number;
  maskPath: string;
};

/** 小地图节点着色（P-ux）：按 kind 的端口色 hex（nodeKindMeta.port 同源）。 */
const MINIMAP_KIND_HEX: Record<string, string> = {
  character: "#35c6d8", scene: "#4ac994", shot: "#9a7cf5", image: "#e7ad3c",
  video: "#fb7185", script: "#9298a3", text: "#7dd3fc", audio: "#f472b6",
  director: "#9ca3af", "smart-clip": "#a3e635", comfyui: "#60a5fa", "frame-analysis": "#818cf8",
};

export function CanvasToolbar({
  visibleNodes,
  selectedNodeId,
  miniMapOpen,
  zoomMenuOpen,
  panel,
  hideEdges,
  gridSnap,
  moveToolActive,
  zoom,
  zoomInputValue,
  onZoomStep,
  onFitCanvas,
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
  onOrganize,
  onToggleMiniMap,
  onToggleHideEdges,
  onToggleGridSnap,
  onToggleZoomMenu,
  onZoomInputChange,
  onCommitZoomInput,
  onZoomIn,
  onZoomOut,
  onFit,
  onSetZoomPreset,
  onOpenAdd,
  onToggleMoveTool,
  onOpenAssets,
  onOpenPanel,
  onShowTutorial,
  onClosePanel,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  hasSelection,
  onDeleteSelected,
  appearance,
  onAppearanceChange,
  onMiniMapPointerDown,
  onMiniMapPointerMove,
  onMiniMapPointerUp,
}: {
  visibleNodes: WorkflowNode[];
  selectedNodeId: string | null;
  miniMapOpen: boolean;
  zoomMenuOpen: boolean;
  panel: null | "shortcuts" | "history" | "characters";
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
  /** 整理画布确认条（LibTV §20.1）：还原/保留 + 10s 默认保留。 */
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
  onOpenPanel: (panel: "shortcuts" | "history" | "characters") => void;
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
}) {
  return (
    <>
      <div className="absolute bottom-[76px] left-4 z-20 flex max-w-[calc(100%-2rem)] items-center gap-1 overflow-x-auto rounded-[12px] border border-line-soft bg-surface-toolbar/95 p-1 shadow-card backdrop-blur-xl md:bottom-4">
        <Tip label="整理画布 Alt+Shift+F"><button type="button" className="grid size-7 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" onClick={onOrganize} aria-label="整理画布"><Maximize2 className="size-3.5" /></button></Tip>
        <Tip label="切换小地图"><button type="button" className={`grid size-7 place-items-center rounded-lg transition hover:bg-surface-hover ${miniMapOpen ? "bg-surface-hover text-ink-bright" : "text-ink-muted"}`} onClick={onToggleMiniMap} aria-label="切换小地图" aria-pressed={miniMapOpen}><MapIcon className="size-3.5" /></button></Tip>
        <Tip label={hideEdges ? "显示节点连线" : "隐藏节点连线"}><button type="button" className={`grid size-7 place-items-center rounded-lg transition hover:bg-surface-hover ${hideEdges ? "bg-surface-hover text-ink-bright" : "text-ink-muted"}`} onClick={onToggleHideEdges} aria-label={hideEdges ? "显示节点连线" : "隐藏节点连线"} aria-pressed={hideEdges}><EyeOff className="size-3.5" /></button></Tip>
        <Tip label={gridSnap ? "关闭网格吸附" : "开启网格吸附"}><button type="button" className={`grid size-7 place-items-center rounded-lg transition hover:bg-surface-hover ${gridSnap ? "bg-surface-hover text-ink-bright" : "text-ink-muted"}`} onClick={onToggleGridSnap} aria-label={gridSnap ? "关闭网格吸附" : "开启网格吸附"} aria-pressed={gridSnap}><Grid3X3 className="size-3.5" /></button></Tip>
              <div className="flex items-center rounded-lg border border-line-soft" data-zoom-pill>
          <Tip label="缩小"><button type="button" aria-label="缩小" className="grid h-7 w-7 place-items-center text-ink-muted transition hover:bg-surface-hover hover:text-ink" onClick={() => onZoomStep(-1)}><Minus className="size-3.5" /></button></Tip>
          <Tip label="缩放适配（Shift+1）"><button type="button" aria-label="缩放适配" data-zoom-fit className="grid h-7 w-7 place-items-center text-ink-muted transition hover:bg-surface-hover hover:text-ink" onClick={onFitCanvas}><Maximize2 className="size-3.5" /></button></Tip>
          <Tip label="放大"><button type="button" aria-label="放大" className="grid h-7 w-7 place-items-center text-ink-muted transition hover:bg-surface-hover hover:text-ink" onClick={() => onZoomStep(1)}><Plus className="size-3.5" /></button></Tip>
        </div>
        <Popover open={zoomMenuOpen} onOpenChange={(open) => { if (open !== zoomMenuOpen) onToggleZoomMenu(); }}>
        <Tip label="缩放"><PopoverTrigger render={<button type="button" className="flex h-7 items-center gap-1 rounded-lg px-2 text-[12px] text-ink-soft transition hover:bg-surface-hover" aria-label="缩放"><span className="tabular-nums">{Math.round(zoom * 100)}%</span><ChevronUp className="size-3" /></button>} /></Tip>
        <PopoverContent side="top" align="start" className="w-[180px] rounded-[12px] p-1 text-ink-soft" data-zoom-menu-panel>
          <label className="flex h-9 items-center gap-2 rounded-lg px-2 text-[12px] text-ink-muted"><span className="shrink-0">缩放比例</span><input type="text" inputMode="numeric" value={zoomInputValue} onChange={(event) => onZoomInputChange(event.target.value)} onBlur={onCommitZoomInput} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onCommitZoomInput(); onToggleZoomMenu(); } }} className="min-w-0 flex-1 rounded-md border border-line-strong bg-surface-app px-2 py-1 text-right text-[12px] text-ink-bright outline-none focus:border-line-strong" aria-label="缩放比例" /></label>
          <div className="my-1 h-px bg-surface-hover" />
          <button type="button" className="flex h-8 w-full items-center justify-between rounded-lg px-2 text-[13px] transition hover:bg-surface-hover" onClick={() => { onZoomIn(); onToggleZoomMenu(); }}><span>放大</span><ZoomIn className="size-3.5 text-ink-muted" /></button>
          <button type="button" className="flex h-8 w-full items-center justify-between rounded-lg px-2 text-[13px] transition hover:bg-surface-hover" onClick={() => { onZoomOut(); onToggleZoomMenu(); }}><span>缩小</span><ZoomOut className="size-3.5 text-ink-muted" /></button>
          <button type="button" className="flex h-8 w-full items-center justify-between rounded-lg px-2 text-[13px] transition hover:bg-surface-hover" onClick={() => { onFit(); onToggleZoomMenu(); }}><span>适合屏幕</span><Maximize2 className="size-3.5 text-ink-muted" /></button>
          <div className="my-1 h-px bg-surface-hover" />
          {CANVAS_ZOOM_PRESETS.map((preset) => <button key={preset} type="button" className="flex h-8 w-full items-center justify-between rounded-lg px-2 text-[13px] transition hover:bg-surface-hover" onClick={() => { onSetZoomPreset(preset); onToggleZoomMenu(); }}><span>{Math.round(preset * 100)}%</span>{Math.abs(zoom - preset) < 0.001 ? <Check className="size-3.5 text-ink-bright" /> : null}</button>)}
        </PopoverContent>
      </Popover>
      <Popover>
        <Tip label="画布外观"><PopoverTrigger render={<button type="button" className="grid size-7 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" aria-label="画布外观" aria-haspopup="dialog"><Palette className="size-3.5" /></button>} /></Tip>
        <PopoverContent side="top" align="start" className="w-[200px] rounded-[12px] p-2 text-ink-soft" data-appearance-panel>
          <div className="px-1 pb-1.5 text-[11px] font-semibold text-ink-muted">主题模式</div>
          <div className="flex rounded-md border border-line-soft bg-surface-node p-0.5" role="group" aria-label="主题模式">
            {([{ id: "dark", label: "深色", Icon: Moon }, { id: "light", label: "浅色", Icon: Sun }] as const).map((item) => (
              <button key={item.id} type="button" aria-pressed={appearance.theme === item.id} onClick={() => onAppearanceChange({ theme: item.id })} className={`flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors duration-150 ${appearance.theme === item.id ? "bg-surface-hover text-ink" : "text-ink-floor hover:text-ink-muted"}`}><item.Icon className="size-3" />{item.label}</button>
            ))}
          </div>
          <div className="px-1 pb-1.5 pt-2.5 text-[11px] font-semibold text-ink-muted">网格样式</div>
          <div className="flex rounded-md border border-line-soft bg-surface-node p-0.5" role="group" aria-label="网格样式">
            {([{ id: "dot", label: "点阵" }, { id: "line", label: "网格线" }, { id: "none", label: "空白" }] as const).map((item) => (
              <button key={item.id} type="button" aria-pressed={appearance.grid === item.id} onClick={() => onAppearanceChange({ grid: item.id })} className={`flex-1 rounded px-2 py-1 text-[11px] font-medium transition-colors duration-150 ${appearance.grid === item.id ? "bg-surface-hover text-ink" : "text-ink-floor hover:text-ink-muted"}`}>{item.label}</button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      </div>

      {miniMapOpen && visibleNodes.length > 0 ? (
        <div className="absolute bottom-[76px] right-4 z-30 hidden overflow-hidden rounded-xl border border-line bg-surface-toolbar/95 p-0 text-ink-soft shadow-card backdrop-blur-md md:bottom-4 md:block" style={{ width: miniMapWidth, height: miniMapHeight }} aria-label="画布小地图">
          <button type="button" className={`absolute inset-0 touch-none overflow-hidden p-0 text-left ${miniMapDraggingRef.current ? "cursor-grabbing" : "cursor-crosshair"}`} aria-label="在小地图中定位画布" onPointerDown={onMiniMapPointerDown} onPointerMove={onMiniMapPointerMove} onPointerUp={onMiniMapPointerUp} onPointerCancel={onMiniMapPointerUp}>
            <svg ref={miniMapSvgRef} width={miniMapWidth} height={miniMapHeight} viewBox={`${projection.worldLeft} ${projection.worldTop} ${projection.worldWidth} ${projection.worldHeight}`} preserveAspectRatio="none" style={{ display: "block", userSelect: "none", pointerEvents: "none" }}>
              {visibleNodes.map((node) => <rect key={node.id} className="react-flow__minimap-node" x={node.box.x} y={node.box.y} width={node.box.width} height={node.box.height} rx={2} ry={2} fill={selectedNodeId === node.id ? "#f2f2f3" : MINIMAP_KIND_HEX[node.kind] ?? "#4b4f57"} shapeRendering="crispEdges" />)}
              <path ref={miniMapMaskRef} className="react-flow__minimap-mask" d={projection.maskPath} fill="rgba(255, 255, 255, 0.04)" fillRule="evenodd" pointerEvents="none" />
            </svg>
          </button>
        </div>
      ) : null}


      <div className="absolute bottom-4 left-1/2 z-20 flex h-[50px] max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-[12px] border border-line-soft bg-surface-toolbar/95 p-1 shadow-card backdrop-blur-xl">
        <Tip label="添加节点"><button type="button" className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground transition hover:opacity-90" onClick={onOpenAdd} aria-label="添加节点"><Plus className="size-4" /></button></Tip>
        <Divider /><Tip label="抓手 H（V 切回选择）"><button type="button" className={`grid size-8 place-items-center rounded-lg transition hover:bg-surface-hover ${moveToolActive ? "bg-surface-hover text-ink-bright" : "text-ink-muted"}`} onClick={onToggleMoveTool} aria-label={moveToolActive ? "切换到选择工具" : "切换到抓手工具"}><Hand className="size-4" /></button></Tip>
        <Divider /><Tip label="素材库"><button type="button" className="grid size-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" onClick={onOpenAssets} aria-label="素材库"><FolderArchive className="size-4" /></button></Tip>
        <Tip label="角色库"><button type="button" className={`grid size-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover ${panel === "characters" ? "bg-surface-hover text-ink-bright" : ""}`} onClick={() => onOpenPanel("characters")} aria-label="角色库" aria-haspopup="dialog" aria-expanded={panel === "characters"}><Users className="size-4" /></button></Tip>
        <Popover open={panel === "history"} onOpenChange={(open) => { if (open) onOpenPanel("history"); else onClosePanel(); }}><Tip label="历史记录"><PopoverTrigger render={<button type="button" className="grid size-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" aria-label="历史记录"><History className="size-4" /></button>} /></Tip>
        <PopoverContent side="top" className="w-[280px] rounded-[12px] p-3 text-ink-soft"><div className="mb-2 flex items-center justify-between"><span className="text-[13px] font-semibold">历史记录</span></div><div className="flex gap-2"><button type="button" className="flex-1 rounded-lg border border-line-strong bg-surface-app px-3 py-2 text-[12px] transition hover:bg-surface-hover disabled:opacity-40" onClick={onUndo} disabled={!canUndo}>撤销 ⌘Z</button><button type="button" className="flex-1 rounded-lg border border-line-strong bg-surface-app px-3 py-2 text-[12px] transition hover:bg-surface-hover disabled:opacity-40" onClick={onRedo} disabled={!canRedo}>重做 ⇧⌘Z</button></div><p className="mt-2 text-[11px] text-ink-muted">画布级快照最多保留 20 步。</p></PopoverContent></Popover>
        <Popover open={panel === "shortcuts"} onOpenChange={(open) => { if (open) onOpenPanel("shortcuts"); else onClosePanel(); }}><Tip label="快捷键"><PopoverTrigger render={<button type="button" className="grid size-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" aria-label="快捷键"><Keyboard className="size-4" /></button>} /></Tip>
        <PopoverContent side="top" className="w-[320px] rounded-[12px] p-3 text-ink-soft"><div className="mb-2 flex items-center justify-between"><span className="text-[13px] font-semibold">快捷键</span></div><dl className="space-y-1 text-[12px]"><div className="flex justify-between"><dt>添加节点</dt><dd className="text-ink-muted">双击画布</dd></div><div className="flex justify-between"><dt>选择 / 抓手工具</dt><dd className="text-ink-muted">V / H</dd></div><div className="flex justify-between"><dt>移动画布</dt><dd className="text-ink-muted">Space + 拖动 / 中键 / 抓手下拖动</dd></div><div className="flex justify-between"><dt>缩放画布</dt><dd className="text-ink-muted">Ctrl + 滚轮</dd></div><div className="flex justify-between"><dt>整理画布</dt><dd className="text-ink-muted">Alt+Shift+F / 0</dd></div><div className="flex justify-between"><dt>恢复 100%</dt><dd className="text-ink-muted">1</dd></div><div className="flex justify-between"><dt>撤销 / 重做</dt><dd className="text-ink-muted">⌘Z / ⇧⌘Z</dd></div><div className="flex justify-between"><dt>删除选中</dt><dd className="text-ink-muted">Delete</dd></div><div className="flex justify-between"><dt>关闭面板</dt><dd className="text-ink-muted">Esc</dd></div></dl></PopoverContent></Popover>
        {hasSelection ? <><Divider /><Tip label="删除选中 Delete"><button type="button" className="grid size-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover hover:text-accent-danger" onClick={onDeleteSelected} aria-label="删除选中"><Trash2 className="size-4" /></button></Tip></> : null}
        <Divider /><Tip label="教程"><button type="button" className="grid size-8 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" onClick={onShowTutorial} aria-label="教程"><GraduationCap className="size-4" /></button></Tip>
      </div>

      <CharacterLibraryModal open={panel === "characters"} onOpenChange={(open) => { if (open) onOpenPanel("characters"); else onClosePanel(); }} onApply={dispatchCharacterLibraryApply} />

      {showStatusLine ? <div className="absolute bottom-[120px] left-1/2 z-20 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-md border border-line-soft bg-surface-popover/92 px-3 py-1.5 text-center text-[11px] font-semibold text-ink-muted shadow-sm backdrop-blur-xl md:bottom-[74px] md:max-w-[calc(100%-340px)]" role="status" aria-live="polite"><span className="truncate">{statusLine}</span>{bannerAction ? <button type="button" onClick={onRedo} className="pointer-events-auto shrink-0 rounded bg-surface-hover px-2 py-0.5 text-[10px] font-bold text-ink transition hover:bg-line-soft" data-banner-redo>{bannerAction.label}</button> : null}</div> : null}
      <CanvasOrganizeConfirm open={organizeConfirm.open} onRestore={organizeConfirm.onRestore} onKeep={organizeConfirm.onKeep} />
    </>
  );
}
