"use client";

// LibTV §11.22.3 空态：标题「新的一天，新的 Skill」+ 换一批 + 4 张 174×63 图卡。
// 数据源：GET /api/v1/portal/skills（游标页，真数据）。
// 三态齐备：loading 骨架 / error 引导文案+重试 / empty 提示；离线不白屏不造假数据。

import { useCallback, useEffect, useState } from "react";
import { Clapperboard, Landmark, RefreshCw, Search, UserRound } from "lucide-react";
import { api } from "@/lib/auth/auth-client";
import { Card } from "@/components/ui/card";

export type PortalSkill = {
  id: string;
  name: string;
  description?: string | null;
  iconAssetId?: string | null;
  category?: string | null;
  /** 目录下发的单次使用积分（0/缺省 = 免费）；只展示，不换算。 */
  priceCredits?: number | null;
  /** 目录可用位：false = 暂不可选（下架/维护），选择面禁用展示。 */
  available?: boolean;
};

/** iconAssetId 可能是直链/站内路径（直接用）或资产 id（走 portal 资产投递端点）。 */
export function skillIconUrl(iconAssetId?: string | null): string | null {
  if (!iconAssetId) return null;
  if (iconAssetId.startsWith("http") || iconAssetId.startsWith("/")) return iconAssetId;
  return `/api/backend/api/v1/portal/assets/${encodeURIComponent(iconAssetId)}`;
}

function CategoryIcon({ category, name }: { category?: string | null; name: string }) {
  const key = `${category ?? ""} ${name}`;
  if (/角色|character/i.test(key)) return <UserRound className="size-3.5 text-ink-muted" />;
  if (/场景|空间|scene|location/i.test(key)) return <Landmark className="size-3.5 text-ink-muted" />;
  if (/拉片|分析|复刻|analy/i.test(key)) return <Search className="size-3.5 text-ink-muted" />;
  return <Clapperboard className="size-3.5 text-ink-muted" />;
}

export function mapSkill(raw: unknown): PortalSkill | null {
  const record = (raw ?? {}) as Record<string, unknown>;
  const id = String(record.id ?? "");
  const name = String(record.name ?? "");
  if (!id || !name) return null;
  return {
    id,
    name,
    description: record.description == null ? null : String(record.description),
    iconAssetId: record.iconAssetId == null ? null : String(record.iconAssetId),
    category: record.category == null ? null : String(record.category),
    priceCredits: typeof record.priceCredits === "number" ? record.priceCredits : null,
    available: record.available === false ? false : true,
  };
}

export function AgentSkillCards({ onUse }: { onUse: (skill: PortalSkill) => void }) {
  const [skills, setSkills] = useState<PortalSkill[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async (nextCursor: string | null) => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ limit: "4" });
      if (nextCursor) query.set("cursor", nextCursor);
      const page = await api<{ items?: unknown[]; nextCursor?: string | null; hasMore?: boolean }>(`/api/v1/portal/skills?${query}`);
      setSkills((page.items ?? []).map(mapSkill).filter((item): item is PortalSkill => Boolean(item)));
      setCursor(page.nextCursor ?? null);
      setHasMore(Boolean(page.hasMore));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(null); }, [load]);

  if (loading && !skills.length) {
    return (
      <div className="grid w-full max-w-[357px] grid-cols-2 gap-2" data-skill-cards="loading" aria-label="Skill 目录加载中">
        {Array.from({ length: 4 }, (_, i) => (
          <Card key={i} className="h-[63px] animate-pulse justify-center gap-1.5 rounded-2xl border border-line-strong bg-surface-input px-3 py-2 ring-0">
            <span className="flex items-center gap-2"><span className="size-6 rounded-md bg-surface-hover" /><span className="h-3 w-20 rounded bg-surface-hover" /></span>
            <span className="h-2.5 w-28 rounded bg-surface-hover/70" />
          </Card>
        ))}
      </div>
    );
  }

  if (failed) {
    return (
      <div className="flex flex-col items-center gap-1.5 py-6 text-center" data-skill-cards="error">
        <Clapperboard className="size-4 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">Skill 目录暂时不可用，在输入框描述你的创意，Agent 会帮你落到画布。</p>
        <button
          type="button"
          className="mt-0.5 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-ink-muted transition hover:bg-surface-hover hover:text-ink"
          onClick={() => void load(null)}
          data-skill-retry
        >
          <RefreshCw className="size-3" /> 重试
        </button>
      </div>
    );
  }

  if (!skills.length) {
    return (
      <p className="py-2 text-center text-[11px] text-ink-floor" data-skill-cards="empty">
        暂无可用 Skill，在输入框描述你的创意即可开始。
      </p>
    );
  }

  return (
    <div className="w-full max-w-[357px]" data-skill-cards="ready">
      {/* 空态主标题在上（EmptyState）——这里只留「换一批」入口，不再起第二行标题。 */}
      {hasMore || cursor ? (
        <div className="mb-1.5 flex justify-end">
          <button
            type="button"
            disabled={loading}
            className="rounded-md px-1.5 py-0.5 text-[11px] text-ink-muted transition-[background-color,color,transform] duration-150 hover:bg-surface-hover hover:text-ink active:scale-[0.96] disabled:cursor-wait disabled:opacity-60"
            onClick={() => void load(cursor)}
            data-skill-shuffle
          >
            {loading ? "加载中…" : "换一批"}
          </button>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {skills.map((skill) => (
          <Card
            key={skill.id}
            className="h-[63px] justify-center rounded-2xl border border-line-strong bg-surface-input p-0 ring-0 transition-[background-color,transform] duration-150 hover:bg-surface-hover active:scale-[0.96]"
          >
            <button
              type="button"
              className="flex size-full flex-col justify-center gap-1 rounded-2xl px-3 py-2 text-left"
              onClick={() => onUse(skill)}
              aria-label={`使用 Skill ${skill.name}`}
            >
              <span className="flex w-full items-center gap-2">
                <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-md bg-surface-hover">
                  {skillIconUrl(skill.iconAssetId) ? <img src={skillIconUrl(skill.iconAssetId)!} alt="" className="size-full object-contain" /> : <CategoryIcon category={skill.category} name={skill.name} />}
                </span>
                <span className="truncate text-xs font-bold text-ink">{skill.name}</span>
              </span>
              {/* ponytail: LibTV 174×63 卡只放得下单行描述；更长文案由数据侧收敛 */}
              <span className="line-clamp-3 text-[11px] leading-4 text-ink-floor">{skill.description ?? "点击直接使用该 Skill"}</span>
            </button>
          </Card>
        ))}
      </div>
    </div>
  );
}
