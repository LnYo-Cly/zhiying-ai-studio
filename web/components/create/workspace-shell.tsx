"use client";

import { X } from "lucide-react";
import type { ReactNode } from "react";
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
  mobileLeftOpen,
  mobileAgentOpen,
  onToggleLeft,
  onToggleAgent,
  onToggleMobileLeft,
  onToggleMobileAgent,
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
  mobileLeftOpen: boolean;
  mobileAgentOpen: boolean;
  onToggleLeft: () => void;
  onToggleAgent: () => void;
  onToggleMobileLeft: () => void;
  onToggleMobileAgent: () => void;
  persistenceLabel: string;
  onExportWorkflow: () => void;
  onClearCanvas: () => void;
}) {
  const canvasInset = `top-[72px] bottom-0 ${leftOpen ? "lg:left-[clamp(248px,22vw,320px)]" : "lg:left-0"} ${agentOpen ? "lg:right-[clamp(336px,25vw,420px)]" : "lg:right-0"}`;

  return (
    <div className="relative size-full overflow-hidden border border-[#2a2c30] bg-[#111214] text-[#f4f4f5] shadow-[0_18px_60px_rgba(0,0,0,0.28)]">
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
        onToggleMobileLeft={onToggleMobileLeft}
        onToggleMobileAgent={onToggleMobileAgent}
        onExportWorkflow={onExportWorkflow}
        onClearCanvas={onClearCanvas}
      />
      <div className={`absolute inset-0 transition-[left,right] duration-200 ${canvasInset}`}>
        {canvas}
      </div>

      <aside className={`absolute bottom-0 left-0 top-[72px] z-40 hidden w-[clamp(248px,22vw,320px)] flex-col border-r border-[#2a2c30] bg-[#18191b] lg:flex ${leftOpen ? "" : "lg:hidden"}`} aria-label="画布和资产">
        <div className="min-h-0 flex-1 overflow-hidden">{leftPanel}</div>
      </aside>

      <aside className={`absolute bottom-0 right-0 top-[72px] z-40 hidden w-[clamp(336px,25vw,420px)] border-l border-[#2a2c30] bg-[#18191b] lg:block ${agentOpen ? "" : "lg:hidden"}`} aria-label="工作区 Agent">
        {agentPanel}
      </aside>

      {mobileLeftOpen || mobileAgentOpen ? <button type="button" className="absolute inset-0 z-40 bg-black/55 lg:hidden" aria-label="关闭抽屉" onClick={() => { if (mobileLeftOpen) onToggleMobileLeft(); if (mobileAgentOpen) onToggleMobileAgent(); }} /> : null}

      {mobileLeftOpen ? (
        <aside className="absolute bottom-0 left-0 top-[72px] z-50 w-[min(88vw,350px)] border-r border-[#2a2c30] bg-[#18191b] shadow-[12px_0_40px_rgba(0,0,0,0.34)] lg:hidden" aria-label="移动端资产和画布目录">
          <div className="flex h-11 items-center justify-between border-b border-[#2a2c30] px-3">
            <span className="text-sm font-black text-[#f1f1f2]">项目内容</span>
            <button type="button" className="grid size-8 place-items-center rounded-md text-[#858a93] hover:bg-[#25272b] hover:text-white" onClick={onToggleMobileLeft} aria-label="关闭项目内容"><X className="size-4" /></button>
          </div>
          <div className="h-[calc(100%-44px)]">{leftPanel}</div>
        </aside>
      ) : null}

      {mobileAgentOpen ? (
        <aside className="absolute inset-x-0 bottom-0 top-[72px] z-50 overflow-hidden rounded-t-xl border-t border-[#2a2c30] bg-[#18191b] shadow-[0_-14px_44px_rgba(0,0,0,0.42)] lg:hidden" aria-label="移动端 Agent">
          <div className="max-h-[72vh]">{agentPanel}</div>
        </aside>
      ) : null}
    </div>
  );
}
