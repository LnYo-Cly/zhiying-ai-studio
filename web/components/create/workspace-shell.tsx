"use client";

import { useEffect, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CanvasHeader } from "./canvas/canvas-header";

export type WorkspaceView = "workflow" | "storyboard" | "worldbook";

// 面板浮岛宽度约束（px）与持久化键：拖宽在 min/max 内钳制，宽度记入 localStorage。
const LEFT_PANEL_KEY = "zhiying.canvas.leftPanelWidth";
const AGENT_PANEL_KEY = "zhiying.canvas.agentPanelWidth";
const LEFT_MIN = 248;
const LEFT_MAX = 380;
const LEFT_DEFAULT = 280;
const AGENT_MIN = 300;
const AGENT_MAX = 460;
const AGENT_DEFAULT = 352;
// 顶栏浮岛高度带：面板岛从其下方开始。
const TOP_INSET = 72;

export function WorkspaceShell({
  view,
  onViewChange,
  projectTitle,
  onProjectTitleChange,
  leftPanel,
  canvas,
  agentPanel,
  leftOpen,
  agentOpen,
  onToggleLeft,
  onToggleAgent,
  persistenceLabel,
  onExportWorkflow,
  onClearCanvas,
}: {
  view: WorkspaceView;
  onViewChange: (view: WorkspaceView) => void;
  projectTitle: string;
  onProjectTitleChange: (title: string) => void;
  leftPanel: ReactNode;
  canvas: ReactNode;
  agentPanel: ReactNode;
  leftOpen: boolean;
  agentOpen: boolean;
  onToggleLeft: () => void;
  onToggleAgent: () => void;
  persistenceLabel: string;
  onExportWorkflow: () => void;
  onClearCanvas: () => void;
}) {
  const [leftWidth, setLeftWidth] = useState(LEFT_DEFAULT);
  const [agentWidth, setAgentWidth] = useState(AGENT_DEFAULT);

  useEffect(() => {
    const restore = (key: string, min: number, max: number, fallback: number) => {
      const raw = window.localStorage.getItem(key);
      const value = raw === null ? NaN : Number(raw);
      return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
    };
    setLeftWidth(restore(LEFT_PANEL_KEY, LEFT_MIN, LEFT_MAX, LEFT_DEFAULT));
    setAgentWidth(restore(AGENT_PANEL_KEY, AGENT_MIN, AGENT_MAX, AGENT_DEFAULT));
  }, []);

  // 面板岛内缘拖宽：钳制 min/max，pointerup 时持久化最终宽度。
  const startResize = (options: { key: string; min: number; max: number; side: "left" | "right"; setWidth: (value: number) => void }) =>
    (down: ReactPointerEvent<HTMLDivElement>) => {
      down.preventDefault();
      const island = down.currentTarget.parentElement;
      if (!island) return;
      const startX = down.clientX;
      const startWidth = island.getBoundingClientRect().width;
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
    // 画布全幅 + 浮动岛屿：画布铺满整壳，顶栏与左右面板都是悬浮岛，
    // 手势与定位互不侵占（岛屿 pointer-events 自身收拢，画布在其外照常操作）。
    <div className="relative size-full overflow-hidden border border-[#2a2c30] bg-[#111214] text-[#f4f4f5] shadow-[0_18px_60px_rgba(0,0,0,0.28)]">
      <div className="absolute inset-0">
        {canvas}
        {!leftOpen ? <EdgeHandle side="left" open={false} onToggle={onToggleLeft} label="资产面板" /> : null}
        {!agentOpen ? <EdgeHandle side="right" open={false} onToggle={onToggleAgent} label="Agent 面板" /> : null}
      </div>

      {leftOpen ? (
        <PanelIsland side="left" width={leftWidth} label="画布和资产" onToggle={onToggleLeft} onResizeStart={startResize({ key: LEFT_PANEL_KEY, min: LEFT_MIN, max: LEFT_MAX, side: "left", setWidth: setLeftWidth })}>
          {leftPanel}
        </PanelIsland>
      ) : null}

      {agentOpen ? (
        <PanelIsland side="right" width={agentWidth} label="工作区 Agent" onToggle={onToggleAgent} onResizeStart={startResize({ key: AGENT_PANEL_KEY, min: AGENT_MIN, max: AGENT_MAX, side: "right", setWidth: setAgentWidth })}>
          {agentPanel}
        </PanelIsland>
      ) : null}

      <CanvasHeader
        view={view}
        onViewChange={onViewChange}
        projectTitle={projectTitle}
        onProjectTitleChange={onProjectTitleChange}
        persistenceLabel={persistenceLabel}
        onExportWorkflow={onExportWorkflow}
        onClearCanvas={onClearCanvas}
      />
    </div>
  );
}

// 面板浮岛：脱离壳体边缘悬浮（留 12px 气隙），圆角 + 阴影 + 毛玻璃；
// 内缘有拖宽条（收起把手半嵌在外侧边缘，箭头指示收起方向）。
function PanelIsland({ side, width, label, onToggle, onResizeStart, children }: { side: "left" | "right"; width: number; label: string; onToggle: () => void; onResizeStart: (event: ReactPointerEvent<HTMLDivElement>) => void; children: ReactNode }) {
  return (
    <aside
      className={`absolute bottom-3 z-[60] flex flex-col overflow-hidden rounded-2xl border border-[#2a2c30] bg-[#18191b]/92 shadow-[0_16px_50px_rgba(0,0,0,0.4)] backdrop-blur-xl ${side === "left" ? "left-3" : "right-3"}`}
      style={{ top: TOP_INSET, width: `min(${side === "left" ? 88 : 90}vw, ${width}px)` }}
      aria-label={label}
    >
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      <div
        onPointerDown={onResizeStart}
        aria-hidden="true"
        className={`absolute inset-y-0 z-[5] w-1.5 cursor-col-resize touch-none transition-colors hover:bg-white/20 ${side === "left" ? "right-0" : "left-0"}`}
      />
      <EdgeHandle side={side} open onToggle={onToggle} label={label} stick />
    </aside>
  );
}

// 边缘把手：面板收起时贴画布边缘（展开入口），面板展开时半嵌在面板岛外缘（收起入口）。
function EdgeHandle({ side, open, onToggle, label, stick = false }: { side: "left" | "right"; open: boolean; onToggle: () => void; label: string; stick?: boolean }) {
  const collapseArrow = side === "left" ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />;
  const expandArrow = side === "left" ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />;
  const placement = stick
    ? side === "left" ? "right-0 translate-x-1/2 rounded-l-xl" : "left-0 -translate-x-1/2 rounded-r-xl"
    : side === "left" ? "left-0 rounded-r-xl" : "right-0 rounded-l-xl";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={open ? `收起${label}` : `展开${label}`}
      title={open ? `收起${label}` : `展开${label}`}
      className={`absolute top-1/2 z-[70] grid h-20 w-6 -translate-y-1/2 place-items-center border border-[#2a2c30] bg-[#1b1c1f]/95 text-[#9ca0a8] shadow-[0_6px_20px_rgba(0,0,0,0.35)] backdrop-blur transition-colors hover:bg-[#282a2e] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${placement}`}
    >
      {open ? collapseArrow : expandArrow}
    </button>
  );
}
