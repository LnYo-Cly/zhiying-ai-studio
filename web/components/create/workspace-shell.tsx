"use client";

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
    <div className="flex size-full flex-col overflow-hidden border border-[#2a2c30] bg-[#111214] text-[#f4f4f5] shadow-[0_18px_60px_rgba(0,0,0,0.28)]">
      <CanvasHeader
        view={view}
        onViewChange={onViewChange}
        projectTitle={projectTitle}
        onProjectTitleChange={onProjectTitleChange}
        persistenceLabel={persistenceLabel}
        leftOpen={leftOpen}
        agentOpen={agentOpen}
        onToggleLeft={onToggleLeft}
        onToggleAgent={onToggleAgent}
        onExportWorkflow={onExportWorkflow}
        onClearCanvas={onClearCanvas}
      />
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
        {leftOpen ? (
          <>
            <ResizablePanel id="left-assets" defaultSize={18} className="min-w-[min(88vw,248px)] max-w-[320px] overflow-hidden border-r border-[#2a2c30] bg-[#18191b]" aria-label="画布和资产">
              {leftPanel}
            </ResizablePanel>
            <ResizableHandle className="bg-[#2a2c30]" />
          </>
        ) : null}
        <ResizablePanel id="canvas" defaultSize={58} className="relative min-w-0 overflow-hidden">
          {canvas}
        </ResizablePanel>
        {agentOpen ? (
          <>
            <ResizableHandle className="bg-[#2a2c30]" />
            <ResizablePanel id="agent" defaultSize={24} className="min-w-[min(90vw,336px)] max-w-[420px] overflow-hidden border-l border-[#2a2c30] bg-[#18191b]" aria-label="工作区 Agent">
              {agentPanel}
            </ResizablePanel>
          </>
        ) : null}
      </ResizablePanelGroup>
    </div>
  );
}
