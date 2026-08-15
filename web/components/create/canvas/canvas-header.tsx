"use client";

import { useEffect, useState, type ReactNode } from "react";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
  onExportWorkflow: () => void;
  onClearCanvas: () => void;
}) {
  const user = useOptionalAuthUser();
  const [balance, setBalance] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    getBalance().then((result) => setBalance(result.balance)).catch(() => setBalance(null));
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2200);
    return () => window.clearTimeout(timer);
  }, [notice]);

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
    // 浮动岛屿：底座 pointer-events-none 让画布手势穿透，仅实体岛接收点击；
    // 岛屿定位不吃魔法数（inset 常量即视觉边距），配色沿用画布既有 token 色系。
    <header className="dark pointer-events-none absolute inset-x-3 top-3 z-[80]">
      <div className="pointer-events-auto flex h-14 items-center justify-between gap-3 rounded-2xl border border-[#292b2f] bg-[#141414]/90 px-3 text-[#f2f2f3] shadow-[0_12px_40px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <StudioBrand compact />
          <div className="relative flex h-11 min-w-0 items-center rounded-xl border border-[#34363b] bg-[#1b1c1f] shadow-[0_4px_14px_rgba(0,0,0,0.18)]">
            <div className="min-w-0 max-w-[42vw] px-3 sm:max-w-[220px]">
              <EditableProjectTitle value={projectTitle} onCommit={onProjectTitleChange} />
              <div className="flex items-center gap-1 text-[10px] text-[#7f838b]">
                <span className={`size-1.5 rounded-full ${persistenceIndicatorClass(persistenceLabel)}`} />
                <span aria-label={persistenceLabel}>{persistenceLabel}</span>
              </div>
            </div>
            <div className="h-6 w-px bg-[#34363b]" />
            <DropdownMenu>
              <DropdownMenuTrigger render={<button type="button" className="flex h-full items-center gap-1 px-3 text-xs font-semibold text-[#e6e6e7] transition hover:bg-white/[0.05]" aria-label="画布菜单" />}>
                画布 1
                <ChevronDown className="size-3.5 text-[#858992]" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-44">
                <DropdownMenuItem onClick={onExportWorkflow}><Download />导出工作流</DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={onClearCanvas}><Trash2 />清空画布</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="flex h-10 items-center rounded-xl border border-[#34363b] bg-[#1b1c1f] p-1" role="tablist" aria-label="工作区视图">
            <ViewButton active={view === "workflow"} label="工作流" onClick={() => onViewChange("workflow")}><Workflow className="size-4" /></ViewButton>
            <ViewButton active={view === "storyboard"} label="故事板" onClick={() => onViewChange("storyboard")}><Clapperboard className="size-4" /></ViewButton>
            <ViewButton active={view === "worldbook"} label="世界书" onClick={() => onViewChange("worldbook")}><Library className="size-4" /></ViewButton>
          </div>
          <button type="button" className="hidden size-10 place-items-center rounded-xl border border-[#34363b] bg-[#1b1c1f] text-[#9ca0a8] transition hover:bg-[#282a2e] hover:text-white lg:grid" onClick={onToggleLeft} aria-label={leftOpen ? "收起资产栏" : "展开资产栏"} title={leftOpen ? "收起资产栏" : "展开资产栏"}>
            <span className="text-[11px] font-black">{leftOpen ? "‹" : "›"}</span>
          </button>
          <button type="button" className="grid size-9 place-items-center rounded-xl border border-[#34363b] bg-[#1b1c1f] text-[#9ca0a8] transition hover:bg-[#282a2e] hover:text-white lg:hidden" onClick={onToggleLeft} aria-label="打开资产栏" title="打开资产栏">
            <Library className="size-4" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <HeaderIconButton label="分享画布" onClick={() => void copyShareLink()}><Share2 className="size-4" /></HeaderIconButton>
          <HeaderIconButton displayClass="hidden sm:grid" label="帮助" onClick={() => announce("按 Space 拖动画布，Ctrl + 滚轮缩放")}><CircleHelp className="size-4" /></HeaderIconButton>
          <HeaderIconButton displayClass="hidden md:grid" label="积分超市" onClick={() => announce("积分超市入口已保留")}><Store className="size-4" /></HeaderIconButton>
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
          <button type="button" className="grid size-10 place-items-center rounded-xl border border-[#34363b] bg-[#1d1e21] text-[#b9bdc6] transition hover:bg-[#2a2b2f] hover:text-white lg:hidden" onClick={onToggleAgent} aria-label="打开 Agent" title="打开 Agent">
            <Bot className="size-4" />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<button type="button" className="grid size-10 place-items-center rounded-xl border border-[#34363b] bg-[#1d1e21] text-[#b9bdc6] transition hover:bg-[#2a2b2f] hover:text-white" aria-label="账户菜单" />}>
              {user ? <span className="grid size-6 place-items-center rounded-full bg-white/10 text-[11px] font-black text-white">{(user.displayName || user.email || "U").slice(0, 1).toUpperCase()}</span> : <UserRound className="size-4" />}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {user ? <>
                <DropdownMenuLabel className="px-3 py-2">
                  <p className="truncate text-xs font-bold text-white">{user.displayName || "当前账户"}</p>
                  <p className="mt-1 truncate text-[11px] font-normal text-[#858992]">{user.email}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" className="text-xs" onClick={() => void logout().then(() => window.location.assign("/login?returnTo=%2Fcanvas"))}><LogOut />退出登录</DropdownMenuItem>
              </> : <DropdownMenuLabel className="px-3 py-2 text-xs text-[#858992]">登录态由工作区保护</DropdownMenuLabel>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {notice ? <div className="pointer-events-none absolute left-1/2 top-full mt-2 -translate-x-1/2 rounded-lg border border-[#34363b] bg-[#202124]/95 px-3 py-1.5 text-[11px] font-semibold text-[#d6d8dc] shadow-lg" role="status">{notice}</div> : null}
    </header>
  );
}

function ViewButton({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" role="tab" aria-selected={active} aria-label={label} title={label} onClick={onClick} className={`grid size-8 place-items-center rounded-lg transition ${active ? "bg-[#303237] text-white shadow-sm" : "text-[#7f838b] hover:bg-white/[0.05] hover:text-white"}`}>{children}</button>;
}

function HeaderIconButton({ label, onClick, displayClass = "grid", children }: { label: string; onClick: () => void; displayClass?: string; children: ReactNode }) {
  return <button type="button" className={`${displayClass} size-10 place-items-center rounded-xl border border-[#34363b] bg-[#1d1e21] text-[#aeb2ba] transition hover:bg-[#2a2b2f] hover:text-white`} onClick={onClick} aria-label={label} title={label}>{children}</button>;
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
