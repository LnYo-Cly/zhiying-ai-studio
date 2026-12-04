"use client";

import { useState } from "react";
import { Camera, Check, Users } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";
import { CompositionSlot, type CompositionImageOption, type DirectorCaptureOption } from "./composition-slot";
import { SortableRefChips } from "./sortable-ref-chip";

/** 角色+场景+构图参考图总资产上限（超 4 置灰提示）。 */
export const SHOT_REF_ASSET_LIMIT = 4;

/**
 * 镜头卡「参考」聚合区（G16）：角色 / 构图组合一区块（data-shot-refs）。
 * 角色 chips 与构图 chips 均支持首参考权重徽标（#1 首参考 / #2 / #3）与拖拽/快捷排序。
 * 场景作参考仍计入总数（sceneAsRef）；风格归属资产条 StyleRefSlot + 世界书面板。
 */
export function ShotRefsBlock({
  shot,
  scene,
  characterOptions,
  compositionImages,
  directorCaptures,
  onPatch,
  onReorder,
}: {
  shot: StoryboardShot;
  scene: SceneSection | undefined;
  characterOptions: { id: string; label: string; previewUrl?: string }[];
  compositionImages: CompositionImageOption[];
  directorCaptures: DirectorCaptureOption[];
  onPatch: (patch: Partial<StoryboardShot>) => void;
  /** 可选参考排序回调（缺省直接走 onPatch 持久化到镜头对象）。 */
  onReorder?: (group: "characters" | "compositions", nextIds: string[]) => void;
}) {
  const [charOpen, setCharOpen] = useState(false);
  const sceneAsRef = Boolean(scene?.locationRefAsReference && scene.locationRef);
  const totalRefs = shot.characterRefs.length + (sceneAsRef ? 1 : 0) + (shot.compositionRefNodeIds?.length ?? 0);
  const atCapacity = totalRefs >= SHOT_REF_ASSET_LIMIT;

  const toggleCharacter = (id: string) => {
    const has = shot.characterRefs.includes(id);
    onPatch({ characterRefs: has ? shot.characterRefs.filter((c) => c !== id) : [...shot.characterRefs, id] });
  };

  const reorderCharacters = (nextIds: string[]) => {
    if (onReorder) onReorder("characters", nextIds);
    else onPatch({ characterRefs: nextIds });
  };

  const reorderCompositions = (nextIds: string[]) => {
    if (onReorder) onReorder("compositions", nextIds);
    else onPatch({ compositionRefNodeIds: nextIds.length ? nextIds : undefined });
  };

  const characterItems = shot.characterRefs.map((id) => {
    const opt = characterOptions.find((o) => o.id === id);
    const label = opt?.label ?? id.slice(0, 8);
    return {
      id,
      label,
      thumbnailUrl: opt?.previewUrl,
      title: `${label}（拖拽或点击按钮调整参考优先级）`,
      removeAriaLabel: `移除角色引用 ${label}`,
    };
  });

  return (
    <div className="space-y-1 rounded-lg border border-line-soft bg-surface-deep/40 p-1.5" data-shot-refs>
      {/* 角色（首参考权重徽标 + 拖拽/快捷排序） */}
      <div className="flex flex-wrap items-center gap-1" data-shot-ref-group="characters">
        <span className="flex w-11 shrink-0 items-center gap-0.5 text-[9px] font-bold uppercase tracking-wider text-ink-floor">
          <Users className="size-2.5" />角色 {shot.characterRefs.length || ""}
        </span>
        <SortableRefChips
          items={characterItems}
          tone="violet"
          onReorder={reorderCharacters}
          onRemove={toggleCharacter}
        />
        <Popover open={charOpen} onOpenChange={setCharOpen}>
          <PopoverTrigger render={<button type="button" className="grid size-5 place-items-center rounded-full border border-dashed border-line-strong text-[12px] leading-none text-ink-floor hover:border-violet-400/50 hover:text-violet-300" aria-label="添加角色引用" />} />
          <PopoverContent align="start" className="w-52 p-1.5">
            {atCapacity ? <p className="px-1 pb-1 text-[10px] font-bold text-accent-warning" data-shot-refs-full>参考上限 {SHOT_REF_ASSET_LIMIT} 张</p> : null}
            <div className="max-h-52 overflow-y-auto">
              {characterOptions.length === 0 ? <p className="px-2 py-3 text-center text-[11px] text-ink-floor">画布上暂无角色/图片节点</p> : characterOptions.map((o) => {
                const isSel = shot.characterRefs.includes(o.id);
                return (
                  <button key={o.id} type="button" disabled={!isSel && atCapacity} className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40 ${isSel ? "text-violet-300" : "text-ink-soft"}`} onClick={() => toggleCharacter(o.id)}>
                    {isSel ? <Check className="size-3 shrink-0" /> : <span className="size-3 shrink-0" />}
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  </button>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>
      </div>
      {/* 构图（多选 + 首参考权重徽标 + 拖拽/快捷排序） */}
      <div className="flex flex-wrap items-center gap-1" data-shot-ref-group="compositions">
        <span className="flex w-11 shrink-0 items-center gap-0.5 text-[9px] font-bold uppercase tracking-wider text-ink-floor">
          <Camera className="size-2.5" />构图 {shot.compositionRefNodeIds?.length || ""}
        </span>
        <CompositionSlot
          value={shot.compositionRefNodeIds}
          imageOptions={compositionImages}
          directorCaptures={directorCaptures}
          onPatch={onPatch}
          onReorder={reorderCompositions}
          atCapacity={atCapacity}
        />
      </div>
      {atCapacity ? <p className="text-[9px] leading-3 text-accent-warning/80">参考上限 {SHOT_REF_ASSET_LIMIT} 张（角色+场景+构图）</p> : null}
    </div>
  );
}
