"use client";

// LibTV §11.22.3 空态：标题「新的一天，新的 Skill」+ 换一批 + 4 张 174×63 图卡。
// 数据源：GET /api/v1/portal/skills（游标页，真数据；离线/空数据时退回引导文案）。

import { useCallback, useEffect, useState } from "react";
import { Clapperboard, Landmark, Search, UserRound } from "lucide-react";
import { api } from "@/lib/auth/auth-client";

type PortalSkill = { id: string; name: string; description?: string | null; iconAssetId?: string | null };

function CategoryIcon({ name }: { name: string }) {
  if (/角色/.test(name)) return <UserRound className="size-3.5 text-[#919191]" />;
  if (/场景|空间/.test(name)) return <Landmark className="size-3.5 text-[#919191]" />;
  if (/拉片|分析|复刻/.test(name)) return <Search className="size-3.5 text-[#919191]" />;
  return <Clapperboard className="size-3.5 text-[#919191]" />;
}

export function AgentSkillCards({ onUse }: { onUse: (skill: PortalSkill) => void }) {
  const [skills, setSkills] = useState<PortalSkill[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async (nextCursor: string | null) => {
    try {
      const query = new URLSearchParams({ limit: "4" });
      if (nextCursor) query.set("cursor", nextCursor);
      const page = await api<{ items?: unknown[]; nextCursor?: string | null; hasMore?: boolean }>(`/api/v1/portal/skills?${query}`);
      const items = (page.items ?? []).map((raw) => {
        const record = (raw ?? {}) as Record<string, unknown>;
        return {
          id: String(record.id ?? ""),
          name: String(record.name ?? ""),
          description: record.description == null ? null : String(record.description),
          iconAssetId: record.iconAssetId == null ? null : String(record.iconAssetId),
        } satisfies PortalSkill;
      }).filter((item) => item.id && item.name);
      setSkills(items);
      setCursor(page.nextCursor ?? null);
      setHasMore(Boolean(page.hasMore));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { void load(null); }, [load]);

  if (failed) {
    return <div className="flex flex-col items-center gap-1 py-6 text-center"><Clapperboard className="size-4 text-muted-foreground" /><p className="text-xs text-muted-foreground">在输入框描述你的创意，Agent 会帮你落到画布。</p></div>;
  }
  if (!skills.length) return null;

  return (
    <div className="w-full max-w-[357px]">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-bold text-[#f1f1f2]">新的一天，新的 Skill</span>
        {hasMore || cursor ? (
          <button type="button" className="rounded-md px-1.5 py-0.5 text-[11px] text-[#919191] transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white active:scale-[0.96]" onClick={() => void load(cursor)}>换一批</button>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {skills.map((skill) => (
          <button
            key={skill.id}
            type="button"
            className="flex h-[63px] flex-col justify-center gap-1 rounded-2xl border border-line-strong bg-surface-input px-3 py-2 text-left transition-[background-color,transform] duration-150 hover:bg-[#25272b] active:scale-[0.96]"
            onClick={() => onUse(skill)}
            aria-label={`使用 Skill ${skill.name}`}
          >
            <span className="flex w-full items-center gap-2">
              <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-md bg-[#2a2c30]">
                {skill.iconAssetId ? <img src={skill.iconAssetId} alt="" className="size-full object-contain" /> : <CategoryIcon name={skill.name} />}
              </span>
              <span className="truncate text-xs font-bold text-[#f1f1f2]">{skill.name}</span>
            </span>
            {/* ponytail: LibTV 174×63 卡只放得下单行描述；更长文案由数据侧收敛 */}
            <span className="line-clamp-2 text-[11px] leading-4 text-ink-floor">{skill.description ?? "点击直接使用该 Skill"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
