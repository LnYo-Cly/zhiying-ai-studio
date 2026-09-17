"use client";

import { useEffect, useState, type ReactNode } from "react";
import { History as HistoryIcon, MessageSquare } from "lucide-react";
import {
  Bot,
  ChevronDown,
  CircleHelp,
  Coins,
  Download,
  Library,
  LogOut,
  Share2,
  Store,
  Trash2,
  UserRound,
} from "lucide-react";
import { useOptionalAuthUser } from "@/components/auth/require-auth";
import { logout } from "@/lib/auth/auth-client";
import { getBalance } from "@/lib/zhiying/billing/client";
import { StudioBrand } from "@/components/studio/studio-brand";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CanvasMemberMenu } from "./canvas-member-menu";
import { NotificationBell } from "./notification-bell";
import type { WorkspaceView } from "../workspace-shell";

export function CanvasHeader({
  view,
  onViewChange,
  projectTitle,
  onProjectTitleChange,
  persistenceLabel,
  projectId,
  presenceAvatars,
  agentOpen,
  onToggleAgent,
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
  persistenceLabel: string;
  /** 协作 P0：成员菜单数据源。 */
  projectId: string;
  /** 协作 P2：presence 头像（follow 入口）。 */
  presenceAvatars?: ReactNode;
  agentOpen: boolean;
  onToggleAgent: () => void;
  onExportWorkflow: () => void;
  onClearCanvas: () => void;
  /** P2 版本历史入口。 */
  onOpenHistory: () => void;
  /** P2 评论模式：点画布留评。 */
  commentMode: boolean;
  onToggleCommentMode: () => void;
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
    // Chromeless 浮顶（无边框幽灵控件）：底座 pointer-events-none 手势穿透，
    // 控件本体无框无底、hover 才给反馈，直接浮在画布上（Figma / infinite-canvas 一派）。
    <header className="pointer-events-none absolute inset-x-3 top-3 z-[80] flex items-center justify-between gap-3">
      <div className="pointer-events-auto flex min-w-0 items-center gap-1.5 text-ink-bright sm:gap-2">
        <StudioBrand compact />
        <div className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-surface-hover">
          <EditableProjectTitle value={projectTitle} onCommit={onProjectTitleChange} />
          <span className="flex shrink-0 items-center gap-1 text-[10px] leading-none text-ink-floor">
            <span title={persistenceLabel === "保存失败" ? "云保存失败——本地副本仍在，检查网络后编辑会自动重试" : persistenceLabel} className={`size-1.5 rounded-full ${persistenceIndicatorClass(persistenceLabel)}`} />
            <span aria-label={persistenceLabel}>{persistenceLabel}</span>
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger render={<button type="button" className="grid size-6 place-items-center rounded-md text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink" aria-label="画布菜单" />}>
              <ChevronDown className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-44">
              <DropdownMenuItem onClick={onOpenHistory}><HistoryIcon className="size-4" />版本历史</DropdownMenuItem>
              <DropdownMenuItem onClick={onExportWorkflow}><Download />导出工作流</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={onClearCanvas}><Trash2 />清空画布</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="hidden items-center gap-1 sm:flex" aria-label="工作区视图">
          <Tabs
            value={view === "worldbook" ? undefined : view}
            onValueChange={(nextView) => onViewChange(nextView as WorkspaceView)}
          >
            <TabsList className="h-8 gap-0 rounded-lg border border-line-soft bg-surface-panel/90 p-0.5" aria-label="视图切换 工作流·故事板·剪辑">
              <TabsTrigger value="workflow" className="h-7 px-2.5 text-[11px]">工作流</TabsTrigger>
              <TabsTrigger value="storyboard" className="h-7 px-2.5 text-[11px]">故事板</TabsTrigger>
              <TabsTrigger value="editing" className="h-7 px-2.5 text-[11px]">剪辑</TabsTrigger>
            </TabsList>
          </Tabs>
          <ViewButton active={view === "worldbook"} label="世界书" onClick={() => onViewChange("worldbook")}><Library className="size-4" /></ViewButton>
        </div>
      </div>

      <div className="pointer-events-auto flex shrink-0 items-center gap-0.5 text-ink-bright sm:gap-1">
        {presenceAvatars}
        <span className="hidden xl:block"><NotificationBell /></span>
        <button
          type="button"
          onClick={onToggleCommentMode}
          aria-pressed={commentMode}
          aria-label={commentMode ? "退出评论模式" : "评论模式：点画布留评"}
          title={commentMode ? "退出评论模式" : "评论模式：点画布留评"}
          data-comment-mode={commentMode ? "on" : "off"}
          className={`relative hidden size-9 place-items-center rounded-lg transition-colors lg:grid ${commentMode ? "bg-surface-hover text-accent-warning" : "text-ink-muted hover:bg-surface-hover hover:text-ink"}`}
        >
          <MessageSquare className="size-4" />
        </button>
        <span className="hidden xl:block"><CanvasMemberMenu projectId={projectId} /></span>
        <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden />
        <HeaderIconButton displayClass="hidden xl:grid" label="分享画布" onClick={() => void copyShareLink()}><Share2 className="size-4" /></HeaderIconButton>
        <HeaderIconButton displayClass="hidden 2xl:grid" label="帮助" onClick={() => announce("按 Space 拖动画布，Ctrl + 滚轮缩放")}><CircleHelp className="size-4" /></HeaderIconButton>
        <HeaderIconButton displayClass="hidden 2xl:grid" label="积分超市" onClick={() => announce("积分超市入口已保留")}><Store className="size-4" /></HeaderIconButton>
        <button type="button" className="relative hidden h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-accent-warning transition-colors hover:bg-surface-hover xl:flex" onClick={() => announce(`当前积分 ${balance ?? "读取中"}`)} title="会员积分">
          <Coins className="size-4" />
          <span className="tabular-nums text-accent-warning">{balance ?? "--"}</span>
        </button>
        <button type="button" onClick={onToggleAgent} aria-pressed={agentOpen} aria-label={agentOpen ? "收起 Agent 面板" : "展开 Agent 面板"} title={agentOpen ? "收起 Agent 面板" : "展开 Agent 面板"} className={`grid size-9 place-items-center rounded-lg transition-colors ${agentOpen ? "bg-surface-hover text-ink" : "text-ink-muted hover:bg-surface-hover hover:text-ink"}`}>
          <Bot className="size-4" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<button type="button" className="grid size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink" aria-label="账户菜单" />}>
            {user ? <span className="grid size-7 place-items-center rounded-full bg-white/10 text-[11px] font-black text-ink">{(user.displayName || user.email || "U").slice(0, 1).toUpperCase()}</span> : <UserRound className="size-4" />}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {user ? <DropdownMenuGroup>
              <DropdownMenuLabel className="px-3 py-2">
                <p className="truncate text-xs font-bold text-ink">{user.displayName || "当前账户"}</p>
                <p className="mt-1 truncate text-[11px] font-normal text-ink-muted">{user.email}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" className="text-xs" onClick={() => void logout().then(() => window.location.assign("/login?returnTo=%2Fcanvas"))}><LogOut />退出登录</DropdownMenuItem>
            </DropdownMenuGroup> : <DropdownMenuGroup><DropdownMenuLabel className="px-3 py-2 text-xs text-ink-muted">登录态由工作区保护</DropdownMenuLabel></DropdownMenuGroup>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {notice ? <div className="pointer-events-none absolute left-1/2 top-full mt-2 -translate-x-1/2 rounded-lg bg-surface-popover/95 px-3 py-1.5 text-[11px] font-semibold text-ink shadow-lg" role="status">{notice}</div> : null}
    </header>
  );
}

function ViewButton({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" role="tab" aria-selected={active} aria-label={label} title={label} onClick={onClick} className={`grid size-9 place-items-center rounded-lg transition-colors ${active ? "bg-surface-hover text-ink" : "text-ink-muted hover:bg-surface-hover hover:text-ink"}`}>{children}</button>;
}

function HeaderIconButton({ label, onClick, displayClass = "grid", children }: { label: string; onClick: () => void; displayClass?: string; children: ReactNode }) {
  return <button type="button" className={`${displayClass} size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink`} onClick={onClick} aria-label={label} title={label}>{children}</button>;
}

function EditableProjectTitle({ value, onCommit }: { value: string; onCommit: (title: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <input value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => onCommit(draft.trim() || "未命名工作区")} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); if (event.key === "Escape") { setDraft(value); event.currentTarget.blur(); } }} aria-label="项目名称" autoComplete="off" spellCheck={false} style={{ width: `${Math.min(280, Math.max(86, (draft.length || 6) * 13 + 18))}px` }} className="min-w-0 rounded border-b border-dashed border-transparent bg-transparent px-0.5 text-[13px] font-semibold tracking-[-0.01em] text-ink outline-none transition hover:border-current focus:border-solid focus:border-line-strong" />;
}

function persistenceIndicatorClass(label: string) {
  if (label === "已保存") return "bg-accent-success";
  if (["读取中", "读取远端", "保存中"].includes(label)) return "bg-accent-warning";
  if (label === "本地副本") return "bg-orange-400";
  return "bg-accent-danger";
}
