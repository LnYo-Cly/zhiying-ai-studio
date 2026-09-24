"use client";

import { Bot, FolderOpen, GraduationCap, Hand, History, Keyboard, Layers, LibraryBig, Users } from "lucide-react";
import type { ReactElement } from "react";
import type { WorkspaceView } from "@/components/create/workspace-shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** 左缘浮动窄轨（LibTV 语法）：唯一常驻 chrome。
 *  上段=左面板 tab（画布/资产/世界书）；中段=画布工具（角色库/历史/快捷键）；
 *  下段=Agent 开关 + 教程。所有面板均为浮层，轨本身不切分画布。 */
export function CanvasRail({
  view,
  leftOpen,
  onOpenTab,
  panel,
  onOpenPanel,
  onClosePanel,
  agentOpen,
  onToggleAgent,
  onShowTutorial,
  moveToolActive,
  onToggleMoveTool,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: {
  view: WorkspaceView;
  /** 左面板浮层是否展开（tab 图标高亮依据）。 */
  leftOpen: boolean;
  onOpenTab: (tab: "canvas" | "assets" | "worldbook") => void;
  /** 画布面板弹层（角色库/历史/快捷键），与底栏同一状态机。 */
  panel: null | "shortcuts" | "history" | "characters";
  onOpenPanel: (panel: "shortcuts" | "history" | "characters") => void;
  onClosePanel: () => void;
  agentOpen: boolean;
  onToggleAgent: () => void;
  onShowTutorial: () => void;
  /** 抓手/选择工具切换（H/V）。 */
  moveToolActive: boolean;
  onToggleMoveTool: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const item = "grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong";
  const active = "bg-surface-hover text-ink";
  const divider = <span aria-hidden="true" className="my-0.5 block h-px w-5 bg-line" />;

  return (
    <>
      {view === "worldbook" ? (
        <Tip label="世界书"><button type="button" onClick={() => onOpenTab("worldbook")} aria-label="世界书" aria-pressed={leftOpen} className={`${item} ${leftOpen ? active : ""}`}><LibraryBig className="size-4" /></button></Tip>
      ) : (
        <>
          <Tip label="画布"><button type="button" onClick={() => onOpenTab("canvas")} aria-label="画布" aria-pressed={leftOpen} className={`${item} ${leftOpen ? active : ""}`}><Layers className="size-4" /></button></Tip>
          <Tip label="资产"><button type="button" onClick={() => onOpenTab("assets")} aria-label="资产" aria-pressed={leftOpen} className={`${item} ${leftOpen ? active : ""}`}><FolderOpen className="size-4" /></button></Tip>
        </>
      )}

      {view === "workflow" ? (
        <>
          {divider}
          <Tip label={moveToolActive ? "选择工具 V" : "抓手工具 H"}><button type="button" onClick={onToggleMoveTool} aria-label={moveToolActive ? "切换到选择工具" : "切换到抓手工具"} aria-pressed={moveToolActive} className={`${item} ${moveToolActive ? active : ""}`}><Hand className="size-4" /></button></Tip>
          <Tip label="角色库"><button type="button" onClick={() => onOpenPanel("characters")} aria-label="角色库" aria-haspopup="dialog" aria-expanded={panel === "characters"} className={`${item} ${panel === "characters" ? active : ""}`}><Users className="size-4" /></button></Tip>
          <Popover open={panel === "history"} onOpenChange={(open) => { if (open) onOpenPanel("history"); else onClosePanel(); }}>
            <Tip label="历史记录"><PopoverTrigger render={<button type="button" aria-label="历史记录" className={`${item} ${panel === "history" ? active : ""}`}><History className="size-4" /></button>} /></Tip>
            <PopoverContent side="right" align="start" className="w-[280px] rounded-[12px] p-3 text-ink-soft">
              <div className="mb-2 flex items-center justify-between"><span className="text-[13px] font-semibold">历史记录</span></div>
              <div className="flex gap-2">
                <button type="button" className="flex-1 rounded-lg border border-line-strong bg-surface-app px-3 py-2 text-[12px] transition hover:bg-surface-hover disabled:opacity-40" onClick={onUndo} disabled={!canUndo}>撤销 ⌘Z</button>
                <button type="button" className="flex-1 rounded-lg border border-line-strong bg-surface-app px-3 py-2 text-[12px] transition hover:bg-surface-hover disabled:opacity-40" onClick={onRedo} disabled={!canRedo}>重做 ⇧⌘Z</button>
              </div>
              <p className="mt-2 text-[11px] text-ink-muted">画布级快照最多保留 20 步。</p>
            </PopoverContent>
          </Popover>
          <Popover open={panel === "shortcuts"} onOpenChange={(open) => { if (open) onOpenPanel("shortcuts"); else onClosePanel(); }}>
            <Tip label="快捷键"><PopoverTrigger render={<button type="button" aria-label="快捷键" className={`${item} ${panel === "shortcuts" ? active : ""}`}><Keyboard className="size-4" /></button>} /></Tip>
            <PopoverContent side="right" align="start" className="w-[320px] rounded-[12px] p-3 text-ink-soft">
              <div className="mb-2 flex items-center justify-between"><span className="text-[13px] font-semibold">快捷键</span></div>
              <dl className="space-y-1 text-[12px]">
                <div className="flex justify-between"><dt>添加节点</dt><dd className="text-ink-muted">双击画布</dd></div>
                <div className="flex justify-between"><dt>选择 / 抓手工具</dt><dd className="text-ink-muted">V / H</dd></div>
                <div className="flex justify-between"><dt>移动画布</dt><dd className="text-ink-muted">Space + 拖动 / 中键 / 抓手下拖动</dd></div>
                <div className="flex justify-between"><dt>缩放画布</dt><dd className="text-ink-muted">Ctrl + 滚轮</dd></div>
                <div className="flex justify-between"><dt>整理画布</dt><dd className="text-ink-muted">Alt+Shift+F / 0</dd></div>
                <div className="flex justify-between"><dt>恢复 100%</dt><dd className="text-ink-muted">1</dd></div>
                <div className="flex justify-between"><dt>撤销 / 重做</dt><dd className="text-ink-muted">⌘Z / ⇧⌘Z</dd></div>
                <div className="flex justify-between"><dt>删除选中</dt><dd className="text-ink-muted">Delete</dd></div>
                <div className="flex justify-between"><dt>关闭面板</dt><dd className="text-ink-muted">Esc</dd></div>
              </dl>
            </PopoverContent>
          </Popover>
        </>
      ) : null}

      <span aria-hidden="true" className="mt-auto" />
      {divider}
      <Tip label={agentOpen ? "收起 Agent" : "展开 Agent"}><button type="button" onClick={onToggleAgent} aria-label={agentOpen ? "收起 Agent 面板" : "展开 Agent 面板"} aria-pressed={agentOpen} className={`${item} ${agentOpen ? active : ""}`}><Bot className="size-4" /></button></Tip>
      <Tip label="教程"><button type="button" onClick={onShowTutorial} aria-label="教程" className={item}><GraduationCap className="size-4" /></button></Tip>
    </>
  );
}

function Tip({ label, children }: { label: string; children: ReactElement }) {
  return <Tooltip><TooltipTrigger render={children} /><TooltipContent side="right" className="border border-line-strong bg-surface-hover text-ink-bright">{label}</TooltipContent></Tooltip>;
}
