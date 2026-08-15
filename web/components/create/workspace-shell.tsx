"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { CanvasHeader } from "./canvas/canvas-header";

export type WorkspaceView = "workflow" | "storyboard" | "worldbook";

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
  return (
    // 画布全幅布局：面板组铺满整壳，顶栏浮岛与面板把手渲染在画布面板内部。
    // 面板尺寸全部交给 react-resizable-panels（minSize 百分比），
    // 不用 CSS min/max-width——那会与 flexGrow 布局打架导致整组溢出。
    <div className="relative size-full overflow-hidden border border-[#2a2c30] bg-[#111214] text-[#f4f4f5] shadow-[0_18px_60px_rgba(0,0,0,0.28)]">
      <ResizablePanelGroup orientation="horizontal" className="size-full">
        {leftOpen ? (
          <>
            <ResizablePanel id="left-assets" defaultSize={18} minSize={14} maxSize={26} className="min-w-0 overflow-hidden border-r border-[#2a2c30] bg-[#18191b]" aria-label="画布和资产">
              {leftPanel}
            </ResizablePanel>
            <ResizableHandle className="bg-[#2a2c30]" />
          </>
        ) : null}
        <ResizablePanel id="canvas" defaultSize={58} minSize={34} className="relative min-w-0 overflow-hidden">
          {canvas}
          <PanelEdgeHandle side="left" open={leftOpen} onToggle={onToggleLeft} label="资产面板" />
          <PanelEdgeHandle side="right" open={agentOpen} onToggle={onToggleAgent} label="Agent 面板" />
          <CanvasHeader
            view={view}
            onViewChange={onViewChange}
            projectTitle={projectTitle}
            onProjectTitleChange={onProjectTitleChange}
            persistenceLabel={persistenceLabel}
            onExportWorkflow={onExportWorkflow}
            onClearCanvas={onClearCanvas}
          />
        </ResizablePanel>
        {agentOpen ? (
          <>
            <ResizableHandle className="bg-[#2a2c30]" />
            <ResizablePanel id="agent" defaultSize={24} minSize={18} maxSize={30} className="min-w-0 overflow-hidden border-l border-[#2a2c30] bg-[#18191b]" aria-label="工作区 Agent">
              {agentPanel}
            </ResizablePanel>
          </>
        ) : null}
      </ResizablePanelGroup>
    </div>
  );
}

// 面板边缘把手：永远贴在面板与画布的交界处（画布面板内 absolute 定位），
// 面板展开/收起都不漂移；箭头方向指示开合，替代原顶栏里的面板开关。
function PanelEdgeHandle({ side, open, onToggle, label }: { side: "left" | "right"; open: boolean; onToggle: () => void; label: string }) {
  const collapseArrow = side === "left" ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />;
  const expandArrow = side === "left" ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={open ? `收起${label}` : `展开${label}`}
      title={open ? `收起${label}` : `展开${label}`}
      className={`absolute top-1/2 z-[70] grid h-20 w-6 -translate-y-1/2 place-items-center border border-[#2a2c30] bg-[#1b1c1f]/90 text-[#9ca0a8] shadow-[0_6px_20px_rgba(0,0,0,0.3)] backdrop-blur transition-colors hover:bg-[#282a2e] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${side === "left" ? "left-0 rounded-r-xl" : "right-0 rounded-l-xl"}`}
    >
      {open ? collapseArrow : expandArrow}
    </button>
  );
}
