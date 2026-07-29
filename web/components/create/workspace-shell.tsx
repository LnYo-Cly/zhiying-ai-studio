"use client";

import Link from "next/link";
import { Bot, ChevronDown, ChevronLeft, ChevronRight, Download, Library, PanelLeft, PanelRight, Sparkles, Trash2, Workflow, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { BalanceBadge } from "@/components/billing/balance-badge";
import { getBalance } from "@/lib/zhiying/billing/client";

export type WorkspaceView = "workflow" | "worldbook";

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
  const canvasInset = `${leftOpen ? "lg:left-[clamp(248px,22vw,320px)]" : "lg:left-0"} ${agentOpen ? "lg:right-[clamp(336px,25vw,420px)]" : "lg:right-0"}`;

  return (
    <div className="relative size-full overflow-hidden border border-[#2a2c30] bg-[#111214] text-[#f4f4f5] shadow-[0_18px_60px_rgba(0,0,0,0.28)]">
      <div className={`absolute inset-0 transition-[left,right] duration-200 ${canvasInset}`}>
        {canvas}
      </div>

      <aside className={`absolute inset-y-0 left-0 z-40 hidden w-[clamp(248px,22vw,320px)] flex-col border-r border-[#2a2c30] bg-[#18191b] lg:flex ${leftOpen ? "" : "lg:hidden"}`} aria-label="画布和资产">
        <LeftProjectHeader projectTitle={projectTitle} onProjectTitleChange={onProjectTitleChange} persistenceLabel={persistenceLabel} leftOpen={leftOpen} onToggleLeft={onToggleLeft} onExportWorkflow={onExportWorkflow} onClearCanvas={onClearCanvas} />
        <div className="min-h-0 flex-1 overflow-hidden">{leftPanel}</div>
      </aside>

      <aside className={`absolute inset-y-0 right-0 z-40 hidden w-[clamp(336px,25vw,420px)] border-l border-[#2a2c30] bg-[#18191b] lg:block ${agentOpen ? "" : "lg:hidden"}`} aria-label="工作区 Agent">
        {agentPanel}
      </aside>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-[60] flex items-start justify-center">
        <div className="pointer-events-auto mt-2 flex items-center rounded-lg border border-[#303237] bg-[#111214]/95 p-0.5 shadow-lg backdrop-blur-xl" role="tablist" aria-label="工作区视图">
          <button type="button" role="tab" aria-selected={view === "workflow"} className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition ${view === "workflow" ? "bg-[#303237] text-white shadow-sm" : "text-[#777c85] hover:text-[#d9dadd]"}`} onClick={() => onViewChange("workflow")}>
            <Workflow className="size-3.5" /> 工作流
          </button>
          <button type="button" role="tab" aria-selected={view === "worldbook"} className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition ${view === "worldbook" ? "bg-[#303237] text-white shadow-sm" : "text-[#777c85] hover:text-[#d9dadd]"}`} onClick={() => onViewChange("worldbook")}>
            <Library className="size-3.5" /> 世界书
          </button>
        </div>
      </div>

      <button type="button" className="absolute right-2 top-2 z-[70] hidden size-8 place-items-center rounded-md text-[#858a93] transition hover:bg-[#25272b] hover:text-white lg:grid" onClick={onToggleAgent} aria-label={agentOpen ? "收起 Agent" : "展开 Agent"} title={agentOpen ? "收起 Agent" : "展开 Agent"}>
        {agentOpen ? <ChevronRight className="size-4" /> : <PanelRight className="size-4" />}
      </button>
      <div className="absolute inset-x-0 top-0 z-[70] flex items-start justify-between px-2 pt-2 lg:hidden">
        <button type="button" className="grid size-8 place-items-center rounded-md bg-[#17181a]/92 text-[#858a93] shadow-lg backdrop-blur-xl transition hover:bg-[#25272b] hover:text-white" onClick={onToggleMobileLeft} aria-label="打开资产和画布目录" title="资产和画布目录">
          <PanelLeft className="size-4" />
        </button>
        <span className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#303237] bg-[#17181a]/92 px-2 text-[11px] font-semibold text-[#c7cad1] shadow-lg backdrop-blur-xl" role="status" aria-live="polite">
          <span className={`size-1.5 shrink-0 rounded-full ${persistenceIndicatorClass(persistenceLabel)}`} />
          {persistenceLabel}
        </span>
        <button type="button" className="grid size-8 place-items-center rounded-md bg-[#17181a]/92 text-[#d2d4d8] shadow-lg backdrop-blur-xl transition hover:bg-[#25272b] hover:text-white" onClick={onToggleMobileAgent} aria-label="打开 Agent" title="打开 Agent">
          <Bot className="size-4" />
        </button>
      </div>

      {mobileLeftOpen || mobileAgentOpen ? <button type="button" className="absolute inset-0 z-40 bg-black/55 lg:hidden" aria-label="关闭抽屉" onClick={() => { if (mobileLeftOpen) onToggleMobileLeft(); if (mobileAgentOpen) onToggleMobileAgent(); }} /> : null}

      {mobileLeftOpen ? (
        <aside className="absolute inset-y-0 left-0 z-50 w-[min(88vw,350px)] border-r border-[#2a2c30] bg-[#18191b] shadow-[12px_0_40px_rgba(0,0,0,0.34)] lg:hidden" aria-label="移动端资产和画布目录">
          <div className="flex h-11 items-center justify-between border-b border-[#2a2c30] px-3">
            <span className="text-sm font-black text-[#f1f1f2]">项目内容</span>
            <button type="button" className="grid size-8 place-items-center rounded-md text-[#858a93] hover:bg-[#25272b] hover:text-white" onClick={onToggleMobileLeft} aria-label="关闭项目内容"><X className="size-4" /></button>
          </div>
          <div className="h-[calc(100%-44px)]">{leftPanel}</div>
        </aside>
      ) : null}

      {mobileAgentOpen ? (
        <aside className="absolute inset-x-0 bottom-0 z-50 max-h-[72vh] overflow-hidden rounded-t-xl border-t border-[#2a2c30] bg-[#18191b] shadow-[0_-14px_44px_rgba(0,0,0,0.42)] lg:hidden" aria-label="移动端 Agent">
          <div className="max-h-[72vh]">{agentPanel}</div>
        </aside>
      ) : null}
    </div>
  );
}

function LeftProjectHeader({
  projectTitle,
  onProjectTitleChange,
  persistenceLabel,
  leftOpen,
  onToggleLeft,
  onExportWorkflow,
  onClearCanvas,
}: {
  projectTitle: string;
  onProjectTitleChange: (title: string) => void;
  persistenceLabel: string;
  leftOpen: boolean;
  onToggleLeft: () => void;
  onExportWorkflow: () => void;
  onClearCanvas: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [balanceInfo, setBalanceInfo] = useState<{ balance: number; plan: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getBalance()
      .then((res) => { if (!cancelled) setBalanceInfo({ balance: res.balance, plan: res.plan }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className="flex h-14 shrink-0 items-center gap-2 border-b border-[#2a2c30] px-3">
      <Link href="/" className="grid size-7 shrink-0 place-items-center rounded-md bg-white text-[#17181a] transition hover:bg-zinc-100" aria-label="返回首页" title="返回首页">
        <Sparkles className="size-3.5" />
      </Link>
      <div ref={menuRef} className="relative min-w-0 flex-1">
        <EditableProjectTitle value={projectTitle} onCommit={onProjectTitleChange} />
        <div className="flex items-center gap-1 text-[10px] text-[#777c85]">
          <span className="truncate">当前工作区 · 画布 1</span>
          <button type="button" className="grid size-4 shrink-0 place-items-center rounded text-[#777c85] hover:bg-[#25272b] hover:text-white" onClick={() => setMenuOpen((current) => !current)} aria-label="打开项目菜单" aria-expanded={menuOpen} title="项目菜单">
            <ChevronDown className="size-3" />
          </button>
        </div>
        {menuOpen ? (
          <div className="absolute left-0 top-[calc(100%+8px)] z-[80] w-44 overflow-hidden rounded-lg border border-[#35383e] bg-[#202225] p-1 shadow-[0_14px_34px_rgba(0,0,0,0.38)]" role="menu" aria-label="项目菜单">
            <button type="button" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-bold text-[#d9dadd] hover:bg-[#2b2d31] hover:text-white" onClick={() => { onExportWorkflow(); setMenuOpen(false); }} role="menuitem">
              <Download className="size-3.5 text-[#9ca0a8]" />
              导出工作流
            </button>
            <button type="button" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-bold text-rose-200 hover:bg-[#4a2530]" onClick={() => { onClearCanvas(); setMenuOpen(false); }} role="menuitem">
              <Trash2 className="size-3.5" />
              清空画布
            </button>
          </div>
        ) : null}
      </div>
      {balanceInfo ? <BalanceBadge balance={balanceInfo.balance} plan={balanceInfo.plan} className="shrink-0" /> : null}
      <span className={`size-1.5 shrink-0 rounded-full ${persistenceIndicatorClass(persistenceLabel)}`} title={persistenceLabel} aria-label={persistenceLabel} />
      <button type="button" className="hidden size-7 shrink-0 place-items-center rounded-md text-[#858a93] transition hover:bg-[#25272b] hover:text-white lg:grid" onClick={onToggleLeft} aria-label={leftOpen ? "收起左侧栏" : "展开左侧栏"} title={leftOpen ? "收起左侧栏" : "展开左侧栏"}>
        {leftOpen ? <ChevronLeft className="size-4" /> : <PanelLeft className="size-4" />}
      </button>
    </div>
  );
}

function persistenceIndicatorClass(label: string) {
  if (label === "已保存") return "bg-emerald-400";
  if (label === "读取中" || label === "读取远端" || label === "保存中") return "bg-amber-400";
  if (label === "本地副本") return "bg-orange-400";
  return "bg-rose-400";
}

function EditableProjectTitle({ value, onCommit }: { value: string; onCommit: (title: string) => void }) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  function commit() {
    const next = draft.trim() || "未命名项目";
    if (next === value) {
      setDraft(value);
      return;
    }
    onCommit(next);
  }

  return (
    <input
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setDraft(value);
          event.currentTarget.blur();
        }
      }}
      aria-label="项目名称"
      autoComplete="off"
      spellCheck={false}
      className="-ml-1 w-full min-w-0 rounded px-1 text-xs font-black tracking-[-0.01em] text-[#f1f1f2] outline-none transition placeholder:text-[#777c85] hover:bg-[#202225] focus:bg-[#202225]"
    />
  );
}
