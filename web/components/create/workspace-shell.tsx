"use client";

// DIRECTION CONTRACT (LibTV 语法重做)
// THESIS: 画布是产品本体——工作流画布铺满全部视口，所有面板与工具都是按需出现的浮层，永不切分画布。
// OWN-WORLD: 冷石墨阶梯 + 青强调（已落地于 globals.css）；浮层=玻璃卡（bg-surface-panel/95 + backdrop-blur + shadow-pop）。
// STORY: 用户打开即见整块画布；左缘浮动窄轨是唯一的常驻 chrome；输入走底部居中命令条。
// FIRST VIEWPORT: inset-0 画布 + 左缘 40px 浮动竖轨 + 顶部浮岛 header + 底部居中命令条 + 右下 minimap；左右面板均以浮层覆盖画布。
// FORM: LibTV canvas-first grammar（用户钉选）；Challenger: 三栏 dock（IDE 语法，已否决——用户认定其「还是原来的界面」）。
// FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { CanvasHeader } from "./canvas/canvas-header";

export type WorkspaceView = "workflow" | "storyboard" | "editing" | "worldbook";

// 浮层面板拖宽钳制（不用 react-resizable-panels：浮层只是覆盖物，不是布局栏）。
const LEFT_KEY = "zhiying.canvas.leftPanelWidth";
const AGENT_KEY = "zhiying.canvas.agentPanelWidth";
const LEFT_MIN = 248;
const LEFT_MAX = 380;
const LEFT_DEFAULT = 280;
// 桌面 Agent 坞默认宽对齐参考输入面（约 480px）。
const AGENT_MIN = 340;
const AGENT_MAX = 560;
const AGENT_DEFAULT = 480;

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
  onImportWorkflow,
  onClearCanvas,
  onOpenHistory,
  onOpenCommandPalette,
  commentMode,
  onToggleCommentMode,
}: {
  view: WorkspaceView;
  onViewChange: (view: WorkspaceView) => void;
  projectTitle: string;
  onProjectTitleChange: (title: string) => void;
  leftPanel: ReactNode;
  /** 左缘浮动窄轨内容（视图相关，由调用方组合：面板 tab + 画布工具 + Agent 开关）。 */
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
  onImportWorkflow?: (file: File) => void;
  onClearCanvas: () => void;
  onOpenHistory: () => void;
  onOpenCommandPalette?: () => void;
  commentMode: boolean;
  onToggleCommentMode: () => void;
}) {
  const [leftWidth, setLeftWidth] = useState(LEFT_DEFAULT);
  const [agentWidth, setAgentWidth] = useState(AGENT_DEFAULT);
  const leftRailRef = useRef<HTMLElement | null>(null);
  const leftPanelRef = useRef<HTMLElement | null>(null);

  // D3：浮层外 pointerdown 关闭左面板——目标在面板外且在左缘窄轨外才触发；
  // 不 preventDefault/stopPropagation，同一按下照常走画布平移/框选/节点选中。
  // <lg 时面板 display:none（Sheet 兜底），computed 守卫跳过避免误清展开态。
  useEffect(() => {
    if (!leftOpen) return;
    function handlePointerDown(event: PointerEvent) {
      const panel = leftPanelRef.current;
      if (!panel || window.getComputedStyle(panel).display === "none") return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panel.contains(target)) return;
      if (leftRailRef.current?.contains(target)) return;
      // 面板拥有的 Portal 菜单（如「更多操作」）挂到 body，DOM 上不在面板内；
      // 带标记的浮层视为面板自身交互，不触发外点收起，否则点击项会先卸载菜单。
      if (target instanceof Element && target.closest("[data-left-panel-overlay]")) return;
      onToggleLeft();
    }
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [leftOpen, onToggleLeft]);

  useEffect(() => {
    const restore = (key: string, min: number, max: number, fallback: number) => {
      const raw = window.localStorage.getItem(key);
      const value = raw === null ? NaN : Number(raw);
      return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
    };
    setLeftWidth(restore(LEFT_KEY, LEFT_MIN, LEFT_MAX, LEFT_DEFAULT));
    setAgentWidth(restore(AGENT_KEY, AGENT_MIN, AGENT_MAX, AGENT_DEFAULT));
  }, []);

  // 浮层外缘拖宽：钳制 min/max，pointerup 时持久化最终宽度。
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
    // LibTV 语法：画布 inset-0 全幅铺满；窄轨/面板/Agent 坞全部是覆盖其上的浮层。
    <div
      className="relative size-full overflow-hidden border border-line-soft bg-surface-deep text-ink shadow-pop"
      // --agent-overlay-w = Agent 坞从视口右缘占用的内距（面板宽 + aside right-3）；
      // 同侧浮层用它做 right/padding 偏移即可让出坞位，0px 时不影响既有定位。
      style={{ "--agent-overlay-w": agentOpen ? `calc(min(90vw, ${agentWidth}px) + 0.75rem)` : "0px" } as CSSProperties}
    >
      <div className="absolute inset-0">{canvas}</div>

      {/* 左缘浮动窄轨：唯一常驻 chrome（展开面板/工具/Agent 入口）。 */}
      <aside
        ref={leftRailRef}
        className="absolute left-3 top-1/2 z-40 hidden -translate-y-1/2 flex-col items-center gap-0.5 rounded-2xl border border-line-soft bg-surface-toolbar p-1 shadow-pop lg:flex"
        aria-label="画布工具栏"
      >
        {leftRail}
      </aside>

      {/* 左面板：按需浮层（覆盖画布，不参与布局）。 */}
      {leftOpen ? (
        <aside
          ref={leftPanelRef}
          className="absolute bottom-4 left-16 top-14 z-30 hidden flex-col overflow-hidden rounded-2xl border border-line-soft bg-surface-panel/95 shadow-pop backdrop-blur-xl lg:flex"
          style={{ width: `min(88vw, ${leftWidth}px)` }}
          aria-label={view === "worldbook" ? "世界书" : "画布和资产"}
        >
          <div className="min-h-0 flex-1 overflow-hidden">{leftPanel}</div>
          <FloatingPanelFooter side="left" label="资产面板" onClose={onToggleLeft} />
          <div
            onPointerDown={startResize({ key: LEFT_KEY, min: LEFT_MIN, max: LEFT_MAX, side: "left", setWidth: setLeftWidth })}
            aria-hidden="true"
            className="absolute inset-y-0 right-0 z-[5] w-1.5 cursor-col-resize touch-none transition-colors hover:bg-surface-hover"
          />
        </aside>
      ) : null}

      {/* Agent 坞：全视图统一的右缘浮层。 */}
      {agentOpen ? (
        <aside
          className="absolute bottom-4 right-3 top-14 z-30 hidden flex-col overflow-hidden rounded-2xl border border-line-soft bg-surface-panel/95 shadow-pop backdrop-blur-xl lg:flex"
          style={{ width: `min(90vw, ${agentWidth}px)` }}
          aria-label="工作区 Agent"
        >
          <div className="min-h-0 flex-1 overflow-hidden">{agentPanel}</div>
          <FloatingPanelFooter side="right" label="Agent" onClose={onToggleAgent} />
          <div
            onPointerDown={startResize({ key: AGENT_KEY, min: AGENT_MIN, max: AGENT_MAX, side: "right", setWidth: setAgentWidth })}
            aria-hidden="true"
            className="absolute inset-y-0 left-0 z-[5] w-1.5 cursor-col-resize touch-none transition-colors hover:bg-surface-hover"
          />
        </aside>
      ) : null}

      <CanvasHeader
        view={view}
        onViewChange={onViewChange}
        projectTitle={projectTitle}
        onProjectTitleChange={onProjectTitleChange}
        persistenceLabel={persistenceLabel}
        projectId={projectId}
        agentOpen={agentOpen}
        onToggleAgent={onToggleAgent}
        presenceAvatars={presenceAvatars}
        onExportWorkflow={onExportWorkflow}
        onImportWorkflow={onImportWorkflow}
        onClearCanvas={onClearCanvas}
        onOpenHistory={onOpenHistory}
        onOpenCommandPalette={onOpenCommandPalette}
        commentMode={commentMode}
        onToggleCommentMode={onToggleCommentMode}
      />

      {/* <lg 兜底：浮层 hidden lg:flex 不渲染，窄屏经 Sheet 触达。 */}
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
    </div>
  );
}

// 浮层面板底部收起键（展开入口在左缘窄轨 / 顶栏 Agent 钮）。
function FloatingPanelFooter({ side, label, onClose }: { side: "left" | "right"; label: string; onClose: () => void }) {
  return (
    <div className={`flex h-9 shrink-0 items-center border-t border-line-soft px-2 ${side === "right" ? "justify-end" : ""}`}>
      <button type="button" onClick={onClose} aria-label={`收起${label}`} title={`收起${label}`} className="grid size-7 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong">
        <X className="size-3.5" />
      </button>
    </div>
  );
}
