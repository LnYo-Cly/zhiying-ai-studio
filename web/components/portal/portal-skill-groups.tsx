"use client";

import { useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { CreationSkill } from "./portal-api";

type SkillGroup = { label: string; skills: CreationSkill[] };

export function PortalSkillGroups({ skills, onSelect, loading }: { skills: CreationSkill[]; onSelect: (skill: CreationSkill) => void; loading?: boolean }) {
  const groups = groupSkills(skills);
  if (groups.length === 0) {
    if (loading) return <SkillSkeleton rows={3} />;
    return null;
  }

  return (
    <div className="relative z-[1] flex flex-col gap-5 px-1 pb-1">
      {groups.map((group) => (
        <section key={group.label} aria-label={`${group.label} Skills`} className="min-w-0">
          <header className="flex h-7 items-center justify-between px-2">
            <h3 className="truncate text-sm font-bold leading-5 text-white">{group.label}</h3>
            <span className="ml-2 shrink-0 text-xs leading-4 text-white/40">共 {group.skills.length} 个</span>
          </header>
          <div className="mt-2 flex flex-col gap-2 lg:flex-row lg:overflow-x-auto lg:pb-1">
            {group.skills.map((skill) => (
              <SkillGroupCard key={skill.id} skill={skill} onSelect={onSelect} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function SkillGroupCard({ skill, onSelect }: { skill: CreationSkill; onSelect: (skill: CreationSkill) => void }) {
  const [imgFailed, setImgFailed] = useState(false);
  const isPath = skill.iconAssetId?.startsWith("/") || skill.iconAssetId?.startsWith("http");
  const coverSrc = skill.iconAssetId && !imgFailed ? (isPath ? skill.iconAssetId : `/api/backend/api/v1/portal/assets/${skill.iconAssetId}`) : null;
  const meta = typeof skill.priceCredits === "number" ? `${skill.priceCredits} 积分` : "知影官方";
  return (
    <div className="group flex w-full gap-3 rounded-[24px] bg-transparent p-2 text-left transition-colors duration-100 ease-[cubic-bezier(0,0,0.2,1)] hover:bg-white/[0.06] focus-within:bg-white/[0.06] lg:w-[358px] lg:shrink-0">
      <div className="relative aspect-video w-[200px] shrink-0 overflow-hidden rounded-2xl bg-white/[0.06]">
        {coverSrc ? (
          <img
            src={coverSrc}
            alt=""
            loading="lazy"
            className="size-full object-cover"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span className="grid size-full place-items-center text-white/40">
            <ImageIcon className="size-6" aria-hidden="true" />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium leading-5 text-white">{skill.name}</div>
          <p className="mt-1 line-clamp-2 text-xs leading-[18px] text-white/45">{skill.description || "暂无说明"}</p>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[11px] leading-[14px] text-white/40">{meta}</span>
          <button
            type="button"
            disabled={!skill.available}
            onClick={() => onSelect(skill)}
            className="inline-flex h-6 shrink-0 items-center rounded-full bg-[var(--brand)] px-3 text-[11px] font-semibold leading-4 text-[var(--brand-foreground)] transition-transform duration-100 ease-[cubic-bezier(0,0,0.2,1)] hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
          >
            使用 Skill
          </button>
        </div>
      </div>
    </div>
  );
}

function groupSkills(skills: CreationSkill[]): SkillGroup[] {
  const groups = new Map<string, CreationSkill[]>();
  for (const skill of skills) {
    const label = skill.category?.trim() || "通用创作";
    groups.set(label, [...(groups.get(label) ?? []), skill]);
  }
  return [...groups.entries()].map(([label, items]) => ({ label, skills: items }));
}

/** 加载骨架：分类标题占位 + 几张脉冲技能卡占位（复用组件库 Skeleton，避免空白→弹出的卡感） */
function SkillSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-5 px-1 pb-1">
      {Array.from({ length: rows }).map((_, i) => (
        <section key={i} className="min-w-0">
          <div className="flex h-7 items-center justify-between px-2">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-3 w-10" />
          </div>
          <div className="mt-2 flex gap-2 overflow-hidden">
            {Array.from({ length: 3 }).map((_, j) => (
              <div key={j} className="flex w-full gap-3 rounded-[24px] p-2 lg:w-[358px] lg:shrink-0">
                <Skeleton className="aspect-video w-[150px] shrink-0 rounded-2xl" />
                <div className="flex flex-1 flex-col justify-center gap-2">
                  <Skeleton className="h-3.5 w-2/3" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
