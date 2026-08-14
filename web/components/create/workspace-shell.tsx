"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CanvasHeader } from "./canvas/canvas-header";

export type WorkspaceView = "workflow" | "storyboard" | "worldbook";

// 画布桌面布局断点（侧栏/Agent 面板仅在桌面以可拖拽面板呈现）。
function useDesktop() {
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setIsDesktop(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return isDesktop;
}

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
  const isDesktop = useDesktop();
  // 头部/工具栏的开合入口按视口路由：桌面开合常驻面板，窄屏弹出移动端抽屉。
  const handleToggleLeft = () => { if (isDesktop) onToggleLeft(); else onToggleMobileLeft(); };
  const handleToggleAgent = () => { if (isDesktop) onToggleAgent(); else onToggleMobileAgent(); };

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
        onToggleLeft={handleToggleLeft}
        onToggleAgent={handleToggleAgent}
        onToggleMobileLeft={onToggleMobileLeft}
        onToggleMobileAgent={onToggleMobileAgent}
        onExportWorkflow={onExportWorkflow}
        onClearCanvas={onClearCanvas}
      />
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
        {isDesktop && leftOpen ? (
          <>
            <ResizablePanel id="left-assets" defaultSize={18} className="min-w-[248px] max-w-[320px] overflow-hidden border-r border-[#2a2c30] bg-[#18191b]" aria-label="画布和资产">
              {leftPanel}
            </ResizablePanel>
            <ResizableHandle className="bg-[#2a2c30]" />
          </>
        ) : null}
        <ResizablePanel id="canvas" defaultSize={58} className="relative min-w-0 overflow-hidden">
          {canvas}
        </ResizablePanel>
        {isDesktop && agentOpen ? (
          <>
            <ResizableHandle className="bg-[#2a2c30]" />
            <ResizablePanel id="agent" defaultSize={24} className="min-w-[336px] max-w-[420px] overflow-hidden border-l border-[#2a2c30] bg-[#18191b]" aria-label="工作区 Agent">
              {agentPanel}
            </ResizablePanel>
          </>
        ) : null}
      </ResizablePanelGroup>

      {mobileLeftOpen ? (
        <Sheet open onOpenChange={(open) => { if (!open) onToggleMobileLeft(); }}>
          <SheetContent side="left" showCloseButton={false} className="top-[72px] h-auto w-[min(88vw,350px)] gap-0 border-r border-[#2a2c30] bg-[#18191b] p-0 sm:max-w-[350px]">
            <SheetHeader className="flex h-11 flex-row items-center justify-between border-b border-[#2a2c30] px-3">
              <SheetTitle className="text-sm font-black text-[#f1f1f2]">项目内容</SheetTitle>
              <button type="button" className="grid size-8 place-items-center rounded-md text-[#858a93] hover:bg-[#25272b] hover:text-white" onClick={onToggleMobileLeft} aria-label="关闭项目内容"><X className="size-4" /></button>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-hidden">{leftPanel}</div>
          </SheetContent>
        </Sheet>
      ) : null}

      {mobileAgentOpen ? (
        <Sheet open onOpenChange={(open) => { if (!open) onToggleMobileAgent(); }}>
          <SheetContent side="bottom" showCloseButton={false} className="top-[72px] gap-0 rounded-t-xl border-t border-[#2a2c30] bg-[#18191b] p-0">
            <SheetTitle className="sr-only">Agent 面板</SheetTitle>
            <div className="max-h-[72vh] overflow-hidden">{agentPanel}</div>
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}
