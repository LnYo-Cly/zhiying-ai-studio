"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bot,
  ChevronDown,
  CircleHelp,
  Clapperboard,
  Coins,
  Download,
  Library,
  LogOut,
  Share2,
  Store,
  Trash2,
  UserRound,
  Workflow,
} from "lucide-react";
import { useOptionalAuthUser } from "@/components/auth/require-auth";
import { logout } from "@/lib/auth/auth-client";
import { getBalance } from "@/lib/zhiying/billing/client";
import { StudioBrand } from "@/components/studio/studio-brand";
import type { WorkspaceView } from "../workspace-shell";

export function CanvasHeader({
  view,
  onViewChange,
  projectTitle,
  onProjectTitleChange,
  persistenceLabel,
  leftOpen,
  agentOpen,
  onToggleLeft,
  onToggleAgent,
  onToggleMobileLeft,
  onToggleMobileAgent,
  onExportWorkflow,
  onClearCanvas,
}: {
  view: WorkspaceView;
  onViewChange: (view: WorkspaceView) => void;
  projectTitle: string;
  onProjectTitleChange: (title: string) => void;
  persistenceLabel: string;
  leftOpen: boolean;
  agentOpen: boolean;
  onToggleLeft: () => void;
  onToggleAgent: () => void;
  onToggleMobileLeft: () => void;
  onToggleMobileAgent: () => void;
  onExportWorkflow: () => void;
  onClearCanvas: () => void;
}) {
  const user = useOptionalAuthUser();
  const [balance, setBalance] = useState<number | null>(null);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    getBalance().then((result) => setBalance(result.balance)).catch(() => setBalance(null));
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!projectMenuOpen && !accountMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!projectMenuRef.current?.contains(target)) setProjectMenuOpen(false);
      if (!accountMenuRef.current?.contains(target)) setAccountMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setProjectMenuOpen(false);
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [accountMenuOpen, projectMenuOpen]);

  const announce = (message: string) => setNotice(message);
  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      announce("画布链接已复制");
    } catch {
      announce("当前浏览器不允许复制链接");
    }
  };

  return (
    <header className="absolute inset-x-0 top-0 z-[80] h-[72px] border-b border-[#292b2f] bg-[#141414]/96 text-[#f2f2f3] shadow-[0_8px_26px_rgba(0,0,0,0.18)] backdrop-blur-xl">
      <div className="flex h-full items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <StudioBrand compact />
          <div ref={projectMenuRef} className="relative flex h-11 min-w-0 items-center rounded-xl border border-[#34363b] bg-[#1b1c1f] shadow-[0_4px_14px_rgba(0,0,0,0.18)]">
            <div className="min-w-0 max-w-[42vw] px-3 sm:max-w-[220px]">
              <EditableProjectTitle value={projectTitle} onCommit={onProjectTitleChange} />
              <div className="flex items-center gap-1 text-[10px] text-[#7f838b]">
                <span className={`size-1.5 rounded-full ${persistenceIndicatorClass(persistenceLabel)}`} />
                <span aria-label={persistenceLabel}>{persistenceLabel}</span>
              </div>
            </div>
            <div className="h-6 w-px bg-[#34363b]" />
            <button type="button" className="flex h-full items-center gap-1 px-3 text-xs font-semibold text-[#e6e6e7] transition hover:bg-white/[0.05]" onClick={() => setProjectMenuOpen((open) => !open)} aria-expanded={projectMenuOpen} aria-haspopup="menu" aria-label="画布菜单">
              画布 1
              <ChevronDown className="size-3.5 text-[#858992]" />
            </button>
            {projectMenuOpen ? <ProjectMenu onExport={onExportWorkflow} onClear={onClearCanvas} /> : null}
          </div>
          <div className="flex h-10 items-center rounded-xl border border-[#34363b] bg-[#1b1c1f] p-1" role="tablist" aria-label="工作区视图">
            <ViewButton active={view === "workflow"} label="工作流" onClick={() => onViewChange("workflow")}><Workflow className="size-4" /></ViewButton>
            <ViewButton active={view === "storyboard"} label="故事板" onClick={() => onViewChange("storyboard")}><Clapperboard className="size-4" /></ViewButton>
            <ViewButton active={view === "worldbook"} label="世界书" onClick={() => onViewChange("worldbook")}><Library className="size-4" /></ViewButton>
          </div>
          <button type="button" className="hidden size-10 place-items-center rounded-xl border border-[#34363b] bg-[#1b1c1f] text-[#9ca0a8] transition hover:bg-[#282a2e] hover:text-white lg:grid" onClick={onToggleLeft} aria-label={leftOpen ? "收起资产栏" : "展开资产栏"} title={leftOpen ? "收起资产栏" : "展开资产栏"}>
            <span className="text-[11px] font-black">{leftOpen ? "‹" : "›"}</span>
          </button>
          <button type="button" className="grid size-9 place-items-center rounded-xl border border-[#34363b] bg-[#1b1c1f] text-[#9ca0a8] transition hover:bg-[#282a2e] hover:text-white lg:hidden" onClick={onToggleMobileLeft} aria-label="打开资产栏" title="打开资产栏">
            <Library className="size-4" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <HeaderIconButton label="分享画布" onClick={() => void copyShareLink()}><Share2 className="size-4" /></HeaderIconButton>
          <HeaderIconButton displayClass="hidden sm:grid" label="帮助" onClick={() => announce("按 Space 拖动画布，Ctrl + 滚轮缩放")}><CircleHelp className="size-4" /></HeaderIconButton>
          <HeaderIconButton displayClass="hidden md:grid" label="积分超市" accent onClick={() => announce("积分超市入口已保留")}><Store className="size-4" /></HeaderIconButton>
          <button type="button" className="relative hidden h-10 items-center gap-2 rounded-xl border border-[#34363b] bg-[#25221a] px-3 text-xs font-semibold text-[#f2d28a] transition hover:border-[#6a5a36] hover:bg-[#302b1e] sm:flex" onClick={() => announce(`当前积分 ${balance ?? "读取中"}`)} title="会员积分">
            <span className="absolute -top-2 left-3 rounded-md bg-[#ffe4a8] px-1.5 py-0.5 text-[9px] font-black text-[#4b3714]">限时 40 折</span>
            <Coins className="size-4" />
            <span>会员特惠40折</span>
            <span className="text-[#fff2c9]">{balance ?? "--"}</span>
          </button>
          <button type="button" className={`hidden h-10 items-center gap-2 rounded-xl border px-3 text-xs font-bold transition lg:inline-flex ${agentOpen ? "border-[#d9d9d9] bg-[#f2f2f3] text-[#161719]" : "border-[#34363b] bg-[#1d1e21] text-[#f1f1f2] hover:bg-[#2a2b2f]"}`} onClick={onToggleAgent} aria-pressed={agentOpen} title={agentOpen ? "收起 Agent" : "打开 Agent"}>
            <Bot className="size-4" />
            <span className="hidden sm:inline">Agent</span>
          </button>
          <button type="button" className="grid size-10 place-items-center rounded-xl border border-[#34363b] bg-[#1d1e21] text-[#b9bdc6] transition hover:bg-[#2a2b2f] hover:text-white lg:hidden" onClick={onToggleMobileAgent} aria-label="打开 Agent" title="打开 Agent">
            <Bot className="size-4" />
          </button>
          <div ref={accountMenuRef} className="relative">
            <button type="button" className="grid size-10 place-items-center rounded-xl border border-[#34363b] bg-[#1d1e21] text-[#b9bdc6] transition hover:bg-[#2a2b2f] hover:text-white" onClick={() => setAccountMenuOpen((open) => !open)} aria-label="账户菜单" aria-expanded={accountMenuOpen} aria-haspopup="menu">
              {user ? <span className="grid size-6 place-items-center rounded-full bg-[#17c7b1] text-[11px] font-black text-[#09201d]">{(user.displayName || user.email || "U").slice(0, 1).toUpperCase()}</span> : <UserRound className="size-4" />}
            </button>
            {accountMenuOpen ? <div className="absolute right-0 top-[calc(100%+8px)] z-[90] w-52 rounded-xl border border-[#34363b] bg-[#202124] p-2 shadow-[0_18px_48px_rgba(0,0,0,0.45)]" role="menu">
              <div className="border-b border-[#34363b] px-3 py-2"><p className="truncate text-xs font-bold text-white">{user?.displayName || "当前账户"}</p><p className="mt-1 truncate text-[11px] text-[#858992]">{user?.email || "登录态由工作区保护"}</p></div>
              {user ? <button type="button" className="mt-1 flex h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-xs text-[#c7cad1] transition hover:bg-white/[0.06] hover:text-white" onClick={() => void logout().then(() => window.location.assign("/login?returnTo=%2Fcanvas"))} role="menuitem"><LogOut className="size-3.5" />退出登录</button> : null}
            </div> : null}
          </div>
        </div>
      </div>
      {notice ? <div className="pointer-events-none absolute left-1/2 top-[calc(100%+10px)] -translate-x-1/2 rounded-lg border border-[#34363b] bg-[#202124]/95 px-3 py-1.5 text-[11px] font-semibold text-[#d6d8dc] shadow-lg" role="status">{notice}</div> : null}
    </header>
  );
}

function ViewButton({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" role="tab" aria-selected={active} aria-label={label} title={label} onClick={onClick} className={`grid size-8 place-items-center rounded-lg transition ${active ? "bg-[#303237] text-white shadow-sm" : "text-[#7f838b] hover:bg-white/[0.05] hover:text-white"}`}>{children}</button>;
}

function HeaderIconButton({ label, onClick, accent = false, displayClass = "grid", children }: { label: string; onClick: () => void; accent?: boolean; displayClass?: string; children: ReactNode }) {
  return <button type="button" className={`${displayClass} size-10 place-items-center rounded-xl border transition ${accent ? "border-[#34363b] bg-[#183c39] text-[#21d9bf] hover:bg-[#20504a]" : "border-[#34363b] bg-[#1d1e21] text-[#aeb2ba] hover:bg-[#2a2b2f] hover:text-white"}`} onClick={onClick} aria-label={label} title={label}>{children}</button>;
}

function ProjectMenu({ onExport, onClear }: { onExport: () => void; onClear: () => void }) {
  return <div className="absolute left-0 top-[calc(100%+8px)] z-[90] w-44 rounded-xl border border-[#34363b] bg-[#202124] p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.45)]" role="menu" aria-label="画布菜单">
    <button type="button" className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-semibold text-[#d6d8dc] transition hover:bg-white/[0.06] hover:text-white" onClick={onExport} role="menuitem"><Download className="size-3.5" />导出工作流</button>
    <button type="button" className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-semibold text-rose-200 transition hover:bg-rose-950/30" onClick={onClear} role="menuitem"><Trash2 className="size-3.5" />清空画布</button>
  </div>;
}

function EditableProjectTitle({ value, onCommit }: { value: string; onCommit: (title: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <input value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => onCommit(draft.trim() || "未命名项目")} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); if (event.key === "Escape") { setDraft(value); event.currentTarget.blur(); } }} aria-label="项目名称" autoComplete="off" spellCheck={false} className="w-full min-w-0 rounded px-1 text-xs font-black tracking-[-0.01em] text-[#f1f1f2] outline-none transition hover:bg-white/[0.05] focus:bg-white/[0.05]" />;
}

function persistenceIndicatorClass(label: string) {
  if (label === "已保存") return "bg-emerald-400";
  if (["读取中", "读取远端", "保存中"].includes(label)) return "bg-amber-400";
  if (label === "本地副本") return "bg-orange-400";
  return "bg-rose-400";
}
