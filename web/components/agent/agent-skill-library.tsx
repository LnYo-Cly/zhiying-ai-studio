"use client";

// 技能库 Dialog（对齐影策截图）：左栏搜索 + 分类侧栏，右侧标题/已选数 +
// 可滚卡片格 + 分页底栏。数据全部来自 GET /api/v1/portal/skills（真游标）；
// 选择只更新会话技能 chips（先选后发），「直接使用」是独立显式快捷入口。
// 分类由已加载条目派生，不代表全库分类；卡片只展示目录真实字段
// （名称/分类/描述/价格积分/可用位），无安装量/作者/版本号可编。

import { useEffect, useMemo, useState } from "react";
import { Check, Plus, RefreshCw, Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { usePortalSkills } from "./agent-portal-skills";
import { skillIconUrl, type PortalSkill } from "./agent-skill-cards";
import { cn } from "@/lib/utils";

const ALL_CATEGORY = "全部技能";
const UNCATEGORIZED = "未分类";

export type AgentSkillLibraryProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 会话已选技能（chips 同源真源）。 */
  selectedSkills: Array<{ id: string; name: string }>;
  /** 切换选中态：selected=true 绑定，false 解绑；不触发任何提交。 */
  onToggleSkill: (skill: PortalSkill, selected: boolean) => void;
  /** 显式快捷入口：合并选中后立即按该 Skill 发起一轮（沿用空态卡语义）。 */
  onQuickUse?: (skill: PortalSkill) => void;
};

export function AgentSkillLibrary({ open, onOpenChange, selectedSkills, onToggleSkill, onQuickUse }: AgentSkillLibraryProps) {
  const { skills, status, hasMore, query, categories, loadMore, search, retry, ensureLoaded } = usePortalSkills();
  const [draftQuery, setDraftQuery] = useState("");
  const [category, setCategory] = useState(ALL_CATEGORY);
  const selectedIds = useMemo(() => new Set(selectedSkills.map((skill) => skill.id)), [selectedSkills]);

  useEffect(() => { if (open) ensureLoaded(); }, [open, ensureLoaded]);
  // 检索词 250ms 防抖：服务端 query 只匹配 name/description（真实契约）。
  useEffect(() => {
    if (!open || draftQuery.trim() === query) return;
    const timer = window.setTimeout(() => search(draftQuery), 250);
    return () => window.clearTimeout(timer);
  }, [open, draftQuery, query, search]);

  const visible = useMemo(
    () => category === ALL_CATEGORY ? skills : skills.filter((skill) => (skill.category?.trim() || UNCATEGORIZED) === category),
    [skills, category],
  );

  const categoryRail = (
    <nav aria-label="技能分类" className="flex gap-1 overflow-x-auto sm:min-h-0 sm:flex-1 sm:flex-col sm:gap-0.5 sm:overflow-y-auto sm:overflow-x-hidden">
      {[ALL_CATEGORY, ...categories.filter((item) => item !== ALL_CATEGORY)].map((item) => (
        <button
          key={item}
          type="button"
          data-skill-category={item}
          aria-pressed={category === item}
          className={cn(
            "shrink-0 rounded-lg px-2.5 py-1.5 text-left text-xs whitespace-nowrap transition-colors sm:whitespace-normal",
            category === item ? "bg-surface-card font-semibold text-ink" : "text-ink-muted hover:bg-surface-hover hover:text-ink",
          )}
          onClick={() => setCategory(item)}
        >
          {item}
        </button>
      ))}
    </nav>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(36rem,calc(100dvh-2rem))] w-[min(48rem,calc(100vw-1rem))] max-w-none gap-0 overflow-hidden p-0 sm:max-w-3xl" data-skill-library>
        <DialogTitle className="sr-only">技能库</DialogTitle>
        {/* 分类侧栏：桌面为固定左栏，窄屏降级为顶部横向滚动 chip 行。 */}
        <aside className="hidden w-40 shrink-0 flex-col gap-2 border-r border-line-soft p-2.5 sm:flex">
          <SearchBox value={draftQuery} onChange={setDraftQuery} />
          <p className="px-1 text-[10px] font-semibold uppercase tracking-wide text-ink-floor">技能分类</p>
          {categoryRail}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-line-soft px-4 py-3">
            <p className="text-sm font-bold text-ink">技能库</p>
            <p className="text-xs text-ink-muted" data-skill-selected-count>已选 {selectedIds.size}</p>
          </div>
          <div className="flex flex-col gap-2 border-b border-line-soft p-2.5 sm:hidden">
            <SearchBox value={draftQuery} onChange={setDraftQuery} />
            {categoryRail}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <SkillGrid status={status} skills={visible} selectedIds={selectedIds} onToggleSkill={onToggleSkill} onQuickUse={onQuickUse} retry={retry} />
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-line-soft px-4 py-2.5">
            <p className="text-[11px] text-ink-muted" data-skill-loaded-count>
              {status === "ready" || status === "loading" ? `已加载 ${skills.length} 个公开技能` : "公开技能目录"}
            </p>
            {hasMore ? (
              <button
                type="button"
                data-skill-loadmore
                disabled={status === "loading"}
                className="rounded-lg border border-line-strong px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:bg-surface-hover disabled:opacity-50"
                onClick={loadMore}
              >
                {status === "loading" ? "加载中…" : "加载更多"}
              </button>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-floor" />
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="搜索技能"
        aria-label="搜索技能"
        data-skill-search
        className="h-8 pl-8 text-xs"
      />
    </div>
  );
}

function SkillGrid({ status, skills, selectedIds, onToggleSkill, onQuickUse, retry }: {
  status: string;
  skills: PortalSkill[];
  selectedIds: Set<string>;
  onToggleSkill: (skill: PortalSkill, selected: boolean) => void;
  onQuickUse?: (skill: PortalSkill) => void;
  retry: () => void;
}) {
  if (status === "loading" && !skills.length) {
    return (
      <div className="grid gap-2 sm:grid-cols-2" data-skill-library="loading">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-28 animate-pulse rounded-xl border border-line-soft bg-surface-hover/50" />
        ))}
      </div>
    );
  }
  if (status === "error" && !skills.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center" data-skill-library="error">
        <p className="text-xs text-ink-muted">技能目录暂时不可用</p>
        <button type="button" data-skill-retry className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-ink-muted transition hover:bg-surface-hover hover:text-ink" onClick={retry}>
          <RefreshCw className="size-3" /> 重试
        </button>
      </div>
    );
  }
  if (!skills.length) {
    return (
      <div className="flex h-full items-center justify-center py-10" data-skill-library="empty">
        <p className="text-xs text-ink-muted">没有匹配的公开技能</p>
      </div>
    );
  }
  return (
    <div className="grid content-start gap-2 sm:grid-cols-2" data-skill-library="ready">
      {skills.map((skill) => (
        <SkillCard
          key={skill.id}
          skill={skill}
          selected={selectedIds.has(skill.id)}
          onToggleSkill={onToggleSkill}
          onQuickUse={onQuickUse}
        />
      ))}
    </div>
  );
}

function SkillCard({ skill, selected, onToggleSkill, onQuickUse }: {
  skill: PortalSkill;
  selected: boolean;
  onToggleSkill: (skill: PortalSkill, selected: boolean) => void;
  onQuickUse?: (skill: PortalSkill) => void;
}) {
  const disabled = skill.available === false;
  const icon = skillIconUrl(skill.iconAssetId);
  return (
    <div
      data-skill-card={skill.id}
      className={cn(
        "flex flex-col gap-1.5 rounded-xl border border-line-soft bg-surface-input p-3 transition-colors",
        selected && "border-line-strong bg-surface-card",
        disabled && "opacity-55",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex max-w-[60%] items-center gap-1 rounded-md bg-surface-hover px-1.5 py-0.5 text-[10px] text-ink-muted">
          {icon ? <img src={icon} alt="" className="size-3 rounded-[3px] object-contain" /> : null}
          <span className="truncate">{skill.category?.trim() || UNCATEGORIZED}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {onQuickUse && !disabled ? (
            <button
              type="button"
              data-skill-quick={skill.id}
              className="rounded-full px-1.5 py-1 text-[10px] text-ink-muted transition hover:bg-surface-hover hover:text-ink"
              title="选中该技能并立即按它发起一轮"
              onClick={() => onQuickUse(skill)}
            >
              直接使用
            </button>
          ) : null}
          <button
            type="button"
            data-skill-toggle={skill.id}
            aria-pressed={selected}
            disabled={disabled}
            title={disabled ? "该技能暂不可用" : selected ? "从会话移除该技能" : "选择该技能，发送消息时随请求提交"}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition disabled:cursor-not-allowed",
              selected ? "bg-ink text-surface-panel" : "bg-surface-hover text-ink hover:bg-surface-card",
            )}
            onClick={() => onToggleSkill(skill, !selected)}
          >
            {selected ? <Check className="size-3" /> : <Plus className="size-3" />}
            {disabled ? "暂不可用" : selected ? "已加入" : "加入"}
          </button>
        </div>
      </div>
      <p className="truncate text-[13px] font-bold text-ink">{skill.name}</p>
      <p className="line-clamp-3 min-h-12 text-[11px] leading-4 text-ink-muted">{skill.description || "暂无描述"}</p>
      {typeof skill.priceCredits === "number" && skill.priceCredits > 0 ? (
        <p className="text-[10px] text-ink-floor">≈{skill.priceCredits} 积分/次</p>
      ) : null}
    </div>
  );
}
