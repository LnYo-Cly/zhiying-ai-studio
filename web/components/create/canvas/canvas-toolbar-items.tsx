"use client";

import {
  AlignHorizontalDistributeCenter,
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
  Minus,
  Moon,
  Palette,
  Plus,
  Sun,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import { Fragment, type ReactElement, type ReactNode } from "react";

import type { ToolbarToolId } from "../hooks/use-toolbar-prefs";
import type { CanvasToolbarProps } from "./canvas-toolbar";
import { DockMagnifyItem } from "./dock-magnify";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CANVAS_ZOOM_PRESETS } from "./canvas-types";

/** 工具组分隔：dock 内的轻竖线（LibTV 工具栏分组惯例）。 */
export function Divider() {
  return <span aria-hidden="true" className="mx-0.5 block h-5 w-px shrink-0 bg-line" />;
}

// 工具栏悬浮提示：Tooltip 走 body portal，吃不到画布暗色作用域，需显式暗色配色。
export function Tip({ label, children }: { label: string; children: ReactElement }) {
  return <Tooltip><TooltipTrigger render={children} /><TooltipContent side="top" className="border border-line-strong bg-surface-hover text-ink-bright">{label}</TooltipContent></Tooltip>;
}

/** 工具所属分组：渲染时按组边界插 Divider，空组自动跳过。 */
const TOOL_GROUPS: Record<ToolbarToolId, number> = {
  add: 0, hand: 0,
  organize: 1, minimap: 1, edges: 1, snap: 1,
  zoom: 2, "zoom-menu": 2, appearance: 2,
  assets: 3, history: 3, shortcuts: 3, tutorial: 3,
};

/** 设置面板用：工具中文名 + 图标。 */
export const TOOLBAR_TOOL_META: Record<ToolbarToolId, { label: string; Icon: LucideIcon }> = {
  add: { label: "添加节点", Icon: Plus },
  hand: { label: "抓手", Icon: Hand },
  organize: { label: "整理画布", Icon: AlignHorizontalDistributeCenter },
  minimap: { label: "小地图", Icon: MapIcon },
  edges: { label: "连线显隐", Icon: EyeOff },
  snap: { label: "网格吸附", Icon: Grid3X3 },
  zoom: { label: "缩放", Icon: ZoomIn },
  "zoom-menu": { label: "缩放比例", Icon: ChevronUp },
  appearance: { label: "画布外观", Icon: Palette },
  assets: { label: "素材库", Icon: FolderArchive },
  history: { label: "历史记录", Icon: History },
  shortcuts: { label: "快捷键", Icon: Keyboard },
  tutorial: { label: "教程", Icon: GraduationCap },
};

/**
 * 13 工具渲染表：从 canvas-toolbar.tsx 原样搬运，逻辑零改。
 * 方形图标钮包 DockMagnifyItem（按钮 size-8→size-full 吃放大外框）；
 * zoom 胶囊/缩放文字钮/条件段不放大（影策 switch 项同样不放大）。
 */
const TOOL_RENDER: Record<ToolbarToolId, (p: CanvasToolbarProps) => ReactNode> = {
  add: (p) => (
    <DockMagnifyItem id="add"><Tip label="添加节点"><button type="button" className="grid size-full place-items-center rounded-lg bg-primary text-primary-foreground transition hover:opacity-90" onClick={p.onOpenAdd} aria-label="添加节点"><Plus className="size-4" /></button></Tip></DockMagnifyItem>
  ),
  hand: (p) => (
    <DockMagnifyItem id="hand"><Tip label="抓手 H（V 切回选择）"><button type="button" className={`grid size-full place-items-center rounded-lg transition hover:bg-surface-hover ${p.moveToolActive ? "bg-surface-hover text-ink-bright" : "text-ink-muted"}`} onClick={p.onToggleMoveTool} aria-label={p.moveToolActive ? "切换到选择工具" : "切换到抓手工具"}><Hand className="size-4" /></button></Tip></DockMagnifyItem>
  ),
  organize: (p) => (
    <DockMagnifyItem id="organize"><Tip label="整理画布 Alt+Shift+F"><button type="button" className="grid size-full place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" onClick={p.onOrganize} aria-label="整理画布"><AlignHorizontalDistributeCenter className="size-4" /></button></Tip></DockMagnifyItem>
  ),
  minimap: (p) => (
    <DockMagnifyItem id="minimap"><Tip label="切换小地图"><button type="button" className={`grid size-full place-items-center rounded-lg transition hover:bg-surface-hover ${p.miniMapOpen ? "bg-surface-hover text-ink-bright" : "text-ink-muted"}`} onClick={p.onToggleMiniMap} aria-label="切换小地图" aria-pressed={p.miniMapOpen}><MapIcon className="size-4" /></button></Tip></DockMagnifyItem>
  ),
  edges: (p) => (
    <DockMagnifyItem id="edges"><Tip label={p.hideEdges ? "显示节点连线" : "隐藏节点连线"}><button type="button" className={`grid size-full place-items-center rounded-lg transition hover:bg-surface-hover ${p.hideEdges ? "bg-surface-hover text-ink-bright" : "text-ink-muted"}`} onClick={p.onToggleHideEdges} aria-label={p.hideEdges ? "显示节点连线" : "隐藏节点连线"} aria-pressed={p.hideEdges}><EyeOff className="size-4" /></button></Tip></DockMagnifyItem>
  ),
  snap: (p) => (
    <DockMagnifyItem id="snap"><Tip label={p.gridSnap ? "关闭网格吸附" : "开启网格吸附"}><button type="button" className={`grid size-full place-items-center rounded-lg transition hover:bg-surface-hover ${p.gridSnap ? "bg-surface-hover text-ink-bright" : "text-ink-muted"}`} onClick={p.onToggleGridSnap} aria-label={p.gridSnap ? "关闭网格吸附" : "开启网格吸附"} aria-pressed={p.gridSnap}><Grid3X3 className="size-4" /></button></Tip></DockMagnifyItem>
  ),
  zoom: (p) => (
    <div className="flex shrink-0 items-center rounded-lg border border-line-soft" data-zoom-pill>
      <Tip label="缩小"><button type="button" aria-label="缩小" className="grid h-7 w-7 place-items-center text-ink-muted transition hover:bg-surface-hover hover:text-ink" onClick={() => p.onZoomStep(-1)}><Minus className="size-3.5" /></button></Tip>
      <Tip label="缩放适配（Shift+1）"><button type="button" aria-label="缩放适配" data-zoom-fit className="grid h-7 w-7 place-items-center text-ink-muted transition hover:bg-surface-hover hover:text-ink" onClick={p.onFitCanvas}><Maximize2 className="size-3.5" /></button></Tip>
      <Tip label="放大"><button type="button" aria-label="放大" className="grid h-7 w-7 place-items-center text-ink-muted transition hover:bg-surface-hover hover:text-ink" onClick={() => p.onZoomStep(1)}><Plus className="size-3.5" /></button></Tip>
    </div>
  ),
  "zoom-menu": (p) => (
    <Popover open={p.zoomMenuOpen} onOpenChange={(open) => { if (open !== p.zoomMenuOpen) p.onToggleZoomMenu(); }}>
      <Tip label="缩放"><PopoverTrigger render={<button type="button" className="flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-[12px] text-ink-soft transition hover:bg-surface-hover" aria-label="缩放"><span className="tabular-nums">{Math.round(p.zoom * 100)}%</span><ChevronUp className="size-3" /></button>} /></Tip>
      <PopoverContent side="top" align="center" className="w-[180px] rounded-[12px] p-1 text-ink-soft" data-zoom-menu-panel>
        <label className="flex h-9 items-center gap-2 rounded-lg px-2 text-[12px] text-ink-muted" htmlFor="canvas-zoom-ratio"><span className="shrink-0">缩放比例</span><input id="canvas-zoom-ratio" name="canvas-zoom-ratio" type="text" inputMode="numeric" value={p.zoomInputValue} onChange={(event) => p.onZoomInputChange(event.target.value)} onBlur={p.onCommitZoomInput} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); p.onCommitZoomInput(); p.onToggleZoomMenu(); } }} className="min-w-0 flex-1 rounded-md border border-line-strong bg-surface-app px-2 py-1 text-right text-[12px] text-ink-bright outline-none focus:border-line-strong" aria-label="缩放比例" /></label>
        <div className="my-1 h-px bg-surface-hover" />
        <button type="button" className="flex h-8 w-full items-center justify-between rounded-lg px-2 text-[13px] transition hover:bg-surface-hover" onClick={() => { p.onZoomIn(); p.onToggleZoomMenu(); }}><span>放大</span><ZoomIn className="size-3.5 text-ink-muted" /></button>
        <button type="button" className="flex h-8 w-full items-center justify-between rounded-lg px-2 text-[13px] transition hover:bg-surface-hover" onClick={() => { p.onZoomOut(); p.onToggleZoomMenu(); }}><span>缩小</span><ZoomOut className="size-3.5 text-ink-muted" /></button>
        <button type="button" className="flex h-8 w-full items-center justify-between rounded-lg px-2 text-[13px] transition hover:bg-surface-hover" onClick={() => { p.onFit(); p.onToggleZoomMenu(); }}><span>适合屏幕</span><Maximize2 className="size-3.5 text-ink-muted" /></button>
        <div className="my-1 h-px bg-surface-hover" />
        {CANVAS_ZOOM_PRESETS.map((preset) => <button key={preset} type="button" className="flex h-8 w-full items-center justify-between rounded-lg px-2 text-[13px] transition hover:bg-surface-hover" onClick={() => { p.onSetZoomPreset(preset); p.onToggleZoomMenu(); }}><span>{Math.round(preset * 100)}%</span>{Math.abs(p.zoom - preset) < 0.001 ? <Check className="size-3.5 text-ink-bright" /> : null}</button>)}
      </PopoverContent>
    </Popover>
  ),
  appearance: (p) => (
    <DockMagnifyItem id="appearance"><Popover>
      <Tip label="画布外观"><PopoverTrigger render={<button type="button" className="grid size-full place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" aria-label="画布外观" aria-haspopup="dialog"><Palette className="size-4" /></button>} /></Tip>
      <PopoverContent side="top" align="center" className="w-[200px] rounded-[12px] p-2 text-ink-soft" data-appearance-panel>
        <div className="px-1 pb-1.5 text-[11px] font-semibold text-ink-muted">主题模式</div>
        <div className="flex rounded-md border border-line-soft bg-surface-node p-0.5" role="group" aria-label="主题模式">
          {([{ id: "dark", label: "深色", Icon: Moon }, { id: "light", label: "浅色", Icon: Sun }] as const).map((item) => (
            <button key={item.id} type="button" aria-pressed={p.appearance.theme === item.id} onClick={() => p.onAppearanceChange({ theme: item.id })} className={`flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors duration-150 ${p.appearance.theme === item.id ? "bg-surface-hover text-ink" : "text-ink-floor hover:text-ink-muted"}`}><item.Icon className="size-3" />{item.label}</button>
          ))}
        </div>
        <div className="px-1 pb-1.5 pt-2.5 text-[11px] font-semibold text-ink-muted">网格样式</div>
        <div className="flex rounded-md border border-line-soft bg-surface-node p-0.5" role="group" aria-label="网格样式">
          {([{ id: "dot", label: "点阵" }, { id: "line", label: "网格线" }, { id: "none", label: "空白" }] as const).map((item) => (
            <button key={item.id} type="button" aria-pressed={p.appearance.grid === item.id} onClick={() => p.onAppearanceChange({ grid: item.id })} className={`flex-1 rounded px-2 py-1 text-[11px] font-medium transition-colors duration-150 ${p.appearance.grid === item.id ? "bg-surface-hover text-ink" : "text-ink-floor hover:text-ink-muted"}`}>{item.label}</button>
          ))}
        </div>
      </PopoverContent>
    </Popover></DockMagnifyItem>
  ),
  assets: (p) => (
    <DockMagnifyItem id="assets"><Tip label="素材库"><button type="button" className="grid size-full place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" onClick={p.onOpenAssets} aria-label="素材库"><FolderArchive className="size-4" /></button></Tip></DockMagnifyItem>
  ),
  history: (p) => (
    <DockMagnifyItem id="history"><Popover open={p.panel === "history"} onOpenChange={(open) => { if (open) p.onOpenPanel("history"); else p.onClosePanel(); }}><Tip label="历史记录"><PopoverTrigger render={<button type="button" className="grid size-full place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" aria-label="历史记录"><History className="size-4" /></button>} /></Tip>
    <PopoverContent side="top" className="w-[280px] rounded-[12px] p-3 text-ink-soft"><div className="mb-2 flex items-center justify-between"><span className="text-[13px] font-semibold">历史记录</span></div><div className="flex gap-2"><button type="button" className="flex-1 rounded-lg border border-line-strong bg-surface-app px-3 py-2 text-[12px] transition hover:bg-surface-hover disabled:opacity-40" onClick={p.onUndo} disabled={!p.canUndo}>撤销 ⌘Z</button><button type="button" className="flex-1 rounded-lg border border-line-strong bg-surface-app px-3 py-2 text-[12px] transition hover:bg-surface-hover disabled:opacity-40" onClick={p.onRedo} disabled={!p.canRedo}>重做 ⇧⌘Z</button></div><p className="mt-2 text-[11px] text-ink-muted">画布级快照最多保留 20 步。</p></PopoverContent></Popover></DockMagnifyItem>
  ),
  shortcuts: (p) => (
    <DockMagnifyItem id="shortcuts"><Popover open={p.panel === "shortcuts"} onOpenChange={(open) => { if (open) p.onOpenPanel("shortcuts"); else p.onClosePanel(); }}><Tip label="快捷键"><PopoverTrigger render={<button type="button" className="grid size-full place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" aria-label="快捷键"><Keyboard className="size-4" /></button>} /></Tip>
    <PopoverContent side="top" className="w-[320px] rounded-[12px] p-3 text-ink-soft"><div className="mb-2 flex items-center justify-between"><span className="text-[13px] font-semibold">快捷键</span></div><dl className="space-y-1 text-[12px]"><div className="flex justify-between"><dt>添加节点</dt><dd className="text-ink-muted">双击画布</dd></div><div className="flex justify-between"><dt>选择 / 抓手工具</dt><dd className="text-ink-muted">V / H</dd></div><div className="flex justify-between"><dt>移动画布</dt><dd className="text-ink-muted">Space + 拖动 / 中键 / 抓手下拖动</dd></div><div className="flex justify-between"><dt>缩放画布</dt><dd className="text-ink-muted">Ctrl + 滚轮</dd></div><div className="flex justify-between"><dt>整理画布</dt><dd className="text-ink-muted">Alt+Shift+F / 0</dd></div><div className="flex justify-between"><dt>恢复 100%</dt><dd className="text-ink-muted">1</dd></div><div className="flex justify-between"><dt>撤销 / 重做</dt><dd className="text-ink-muted">⌘Z / ⇧⌘Z</dd></div><div className="flex justify-between"><dt>删除选中</dt><dd className="text-ink-muted">Delete</dd></div><div className="flex justify-between"><dt>关闭面板</dt><dd className="text-ink-muted">Esc</dd></div></dl></PopoverContent></Popover></DockMagnifyItem>
  ),
  tutorial: (p) => (
    <DockMagnifyItem id="tutorial"><Tip label="教程"><button type="button" className="grid size-full place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover" onClick={p.onShowTutorial} aria-label="教程"><GraduationCap className="size-4" /></button></Tip></DockMagnifyItem>
  ),
};

/** 按偏好顺序渲染可见工具，组边界插 Divider。 */
export function ToolbarItems({ toolbarProps, order, hidden }: { toolbarProps: CanvasToolbarProps; order: ToolbarToolId[]; hidden: ToolbarToolId[] }) {
  const visible = order.filter((id) => !hidden.includes(id));
  return visible.map((id, index) => {
    const prev = index > 0 ? visible[index - 1] : null;
    const crossed = prev !== null && TOOL_GROUPS[prev] !== TOOL_GROUPS[id];
    return <Fragment key={id}>{crossed ? <Divider /> : null}{TOOL_RENDER[id](toolbarProps)}</Fragment>;
  });
}
