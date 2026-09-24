"use client";

import { useEffect, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { CanvasHeader } from "./canvas/canvas-header";

export type WorkspaceView = "workflow" | "storyboard" | "editing" | "worldbook";

// 三栏 dock 手写像素宽度（不用 react-resizable-panels：条件重挂载的面板会回退
// flexGrow:1 与画布 58 相比只剩一条缝）。拖宽钳制 min/max，宽度持久化 localStorage。
const LEFT_KEY = "zhiying.canvas.leftPanelWidth";
const AGENT_KEY = "zhiying.canvas.agentPanelWidth";
const LEFT_MIN = 248;
const LEFT_MAX = 380;
const LEFT_DEFAULT = 280;
const AGENT_MIN = 300;
const AGENT_MAX = 460;
const AGENT_DEFAULT = 352;

export function WorkspaceShell({
  view,
  onViewChange,
  projectTitle,
  onProjectTitleChange,
  leftPanel,
  leftRail,
  canvas,
  agentPanel,
  leftOpen,
  agentOpen,
  onToggleLeft,
  onToggleAgent,
  mobileLeftOpen,
  mobileAgentOpen,
  onCloseMobileLeft,
  onCloseMobileAgent,
  persistenceLabel,
  projectId,
  presenceAvatars,
  onExportWorkflow,
  onClearCanvas,
  onOpenHistory,
  commentMode,
  onToggleCommentMode,
}: {
  view: WorkspaceView;
  onViewChange: (view: WorkspaceView) => void;
  projectTitle: string;
  onProjectTitleChange: (title: string) => void;
  leftPanel: ReactNode;
  /** 左面板收起时渲染在 48px 窄轨内的直达图标（视图相关，由调用方组合）。 */
  leftRail?: ReactNode;
  canvas: ReactNode;
  agentPanel: ReactNode;
  leftOpen: boolean;
  agentOpen: boolean;
  onToggleLeft: () => void;
  onToggleAgent: () => void;
  /** <lg 侧栏 Sheet：资产/世界书面板在窄屏的兜底入口。 */
  mobileLeftOpen: boolean;
  mobileAgentOpen: boolean;
  onCloseMobileLeft: () => void;
  onCloseMobileAgent: () => void;
  persistenceLabel: string;
  /** 协作 P0：成员菜单挂顶栏需要。 */
  projectId: string;
  /** 协作 P2：presence 头像列（follow 入口）。 */
  presenceAvatars?: ReactNode;
  onExportWorkflow: () => void;
  onClearCanvas: () => void;
  onOpenHistory: () => void;
  commentMode: boolean;
  onToggleCommentMode: () => void;
}) {
  const [leftWidth, setLeftWidth] = useState(LEFT_DEFAULT);
  const [agentWidth, setAgentWidth] = useState(AGENT_DEFAULT);
  // 剪辑/故事板视图中央面需要全宽：Agent 坞切换为右缘浮层，不参与三栏分配。
  const agentDockOverlay = view === "editing" || view === "storyboard";

  useEffect(() => {
    const restore = (key: string, min: number, max: number, fallback: number) => {
      const raw = window.localStorage.getItem(key);
      const value = raw === null ? NaN : Number(raw);
      return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
    };
    setLeftWidth(restore(LEFT_KEY, LEFT_MIN, LEFT_MAX, LEFT_DEFAULT));
    setAgentWidth(restore(AGENT_KEY, AGENT_MIN, AGENT_MAX, AGENT_DEFAULT));
  }, []);

  // 面板外缘拖宽：钳制 min/max，pointerup 时持久化最终宽度。
  const startResize = (options: { key: string; min: number; max: number; side: "left" | "right"; setWidth: (value: number) => void }) =>
    (down: ReactPointerEvent<HTMLDivElement>) => {
      down.preventDefault();
      const panel = down.currentTarget.parentElement;
      if (!panel) return;
      const startX = down.clientX;
      const startWidth = panel.getBoundingClientRect().width;
      const clamp = (value: number) => Math.min(options.max, Math.max(options.min, value));
      const widthAt = (x: number) => clamp(options.side === "left" ? startWidth + (x - startX) : startWidth - (x - startX));
      const onMove = (move: PointerEvent) => options.setWidth(widthAt(move.clientX));
      const onUp = (up: PointerEvent) => {
        window.localStorage.setItem(options.key, String(widthAt(up.clientX)));
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    };

  return (
    // 三栏 dock 骨架：左资产面板 + 中画布 + 右 Agent 面板；
    // 顶栏为透明浮岛悬浮于画布列；面板收起入口在面板底部、展开入口在底栏资产管理按钮。
    <div className="flex size-full overflow-hidden border border-line-soft bg-surface-deep text-ink shadow-pop">
      {leftOpen ? (
        <aside className="relative hidden shrink-0 flex-col border-r border-line-soft bg-surface-panel lg:flex" style={{ width: `min(88vw, ${leftWidth}px)` }} aria-label="画布和资产">
          <div className="min-h-0 flex-1 overflow-hidden">{leftPanel}</div>
          <PanelFooter side="left" label="资产面板" onClose={onToggleLeft} />
          <div
            onPointerDown={startResize({ key: LEFT_KEY, min: LEFT_MIN, max: LEFT_MAX, side: "left", setWidth: setLeftWidth })}
            aria-hidden="true"
            className="absolute inset-y-0 right-0 z-[5] w-1.5 cursor-col-resize touch-none transition-colors hover:bg-surface-hover"
          />
        </aside>
      ) : (
        // 收起不消失：48px 图标窄轨保留展开键与直达 tab 图标（LibTV 式 dock）。
        <aside className="hidden w-12 shrink-0 flex-col items-center gap-1 border-r border-line-soft bg-surface-panel py-2 lg:flex" aria-label={view === "worldbook" ? "世界书（已收起）" : "画布和资产（已收起）"}>
          <button type="button" onClick={onToggleLeft} aria-label={view === "worldbook" ? "展开世界书面板" : "展开资产面板"} title={view === "worldbook" ? "展开世界书面板" : "展开资产面板"} className="grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong">
            <ChevronRight className="size-4" />
          </button>
          {leftRail}
        </aside>
      )}

      <div className="relative min-w-0 flex-1" style={{ "--agent-overlay-w": agentDockOverlay && agentOpen ? `min(90vw, ${agentWidth}px)` : "0px" } as CSSProperties}>
        {canvas}
        <CanvasHeader
          view={view}
          onViewChange={onViewChange}
          projectTitle={projectTitle}
          onProjectTitleChange={onProjectTitleChange}
          persistenceLabel={persistenceLabel}
          projectId={projectId}
          presenceAvatars={presenceAvatars}
          agentOpen={agentOpen}
          onToggleAgent={onToggleAgent}
          onExportWorkflow={onExportWorkflow}
          onClearCanvas={onClearCanvas}
          onOpenHistory={onOpenHistory}
          commentMode={commentMode}
          onToggleCommentMode={onToggleCommentMode}
        />
        {/* 剪辑/故事板吃满中央列：Agent 坞改为右缘浮层，不再挤压时间线/资产格宽度。 */}
        {agentDockOverlay && agentOpen ? (
          <aside className="absolute inset-y-0 right-0 z-[60] hidden flex-col border-l border-line-soft bg-surface-panel shadow-pop lg:flex" style={{ width: `min(90vw, ${agentWidth}px)` }} aria-label="工作区 Agent">
            <div className="min-h-0 flex-1 overflow-hidden">{agentPanel}</div>
            <div
              onPointerDown={startResize({ key: AGENT_KEY, min: AGENT_MIN, max: AGENT_MAX, side: "right", setWidth: setAgentWidth })}
              aria-hidden="true"
              className="absolute inset-y-0 left-0 z-[5] w-1.5 cursor-col-resize touch-none transition-colors hover:bg-surface-hover"
            />
          </aside>
        ) : null}
      </div>

      {/* <lg 兜底：侧栏 hidden lg:flex 直接消失会让资产/Agent 在窄屏不可达（此前
          mobileLeftOpen 只有 setter 无消费者）。同一面板组件用 Sheet 承载。 */}
      <Sheet open={mobileLeftOpen} onOpenChange={(next) => { if (!next) onCloseMobileLeft(); }}>
        <SheetContent side="left" className="w-[min(88vw,340px)] gap-0 border-r border-line-soft bg-surface-panel p-0">
          <SheetTitle className="sr-only">资产面板</SheetTitle>
          <div className="min-h-0 flex-1 overflow-hidden">{leftPanel}</div>
        </SheetContent>
      </Sheet>
      <Sheet open={mobileAgentOpen} onOpenChange={(next) => { if (!next) onCloseMobileAgent(); }}>
        <SheetContent side="right" className="w-[min(90vw,360px)] gap-0 border-l border-line-soft bg-surface-panel p-0">
          <SheetTitle className="sr-only">Agent 面板</SheetTitle>
          <div className="min-h-0 flex-1 overflow-hidden">{agentPanel}</div>
        </SheetContent>
      </Sheet>

      {agentOpen && !agentDockOverlay ? (
        <aside className="relative hidden shrink-0 flex-col border-l border-line-soft bg-surface-panel lg:flex" style={{ width: `min(90vw, ${agentWidth}px)` }} aria-label="工作区 Agent">
          <div className="min-h-0 flex-1 overflow-hidden">{agentPanel}</div>
          <div
            onPointerDown={startResize({ key: AGENT_KEY, min: AGENT_MIN, max: AGENT_MAX, side: "right", setWidth: setAgentWidth })}
            aria-hidden="true"
            className="absolute inset-y-0 left-0 z-[5] w-1.5 cursor-col-resize touch-none transition-colors hover:bg-surface-hover"
          />
        </aside>
      ) : null}
    </div>
  );
}

// 面板底部收起键：面板展开时的收起入口（展开入口在底栏资产管理按钮 / 顶栏 Agent 钮）。
function PanelFooter({ side, label, onClose }: { side: "left" | "right"; label: string; onClose: () => void }) {
  return (
    <div className="flex h-10 shrink-0 items-center border-t border-line-soft px-3">
      <button type="button" onClick={onClose} aria-label={`收起${label}`} title={`收起${label}`} className="flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong">
        {side === "left" ? <ChevronLeft className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        收起
      </button>
    </div>
  );
}
