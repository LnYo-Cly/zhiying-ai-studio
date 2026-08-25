"use client";

import { useState } from "react";
import { Camera, Check, MapPin, Palette, Users } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { parseHeading } from "@/lib/zhiying/script-storyboard";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";
import { CompositionSlot, type CompositionImageOption, type DirectorCaptureOption } from "./composition-slot";

/** 角色+场景+构图参考图总资产上限（超 4 置灰提示）。 */
export const SHOT_REF_ASSET_LIMIT = 4;

/**
 * 镜头卡「参考」聚合区（G16）：角色 / 构图 / 场景 / 风格四组合一区块（data-shot-refs）。
 * 角色 chips 可选可删；构图多选（compositionRefNodeIds）；场景/风格只读展示
 * （编辑入口在「剧本」Tab 的场块/资产条，点击仅提示定位）。参考总资产 ≤4。
 */
export function ShotRefsBlock({ shot, scene, characterOptions, compositionImages, directorCaptures, styleTitle, onPatch }: {
  shot: StoryboardShot;
  scene: SceneSection | undefined;
  characterOptions: { id: string; label: string; previewUrl?: string }[];
  compositionImages: CompositionImageOption[];
  directorCaptures: DirectorCaptureOption[];
  /** 风格引用节点标题（script-panel 资产条解析；未接线时显示「未设」）。 */
  styleTitle?: string;
  onPatch: (patch: Partial<StoryboardShot>) => void;
}) {
  const [charOpen, setCharOpen] = useState(false);
  const sceneAsRef = Boolean(scene?.locationRefAsReference && scene.locationRef);
  const totalRefs = shot.characterRefs.length + (sceneAsRef ? 1 : 0) + (shot.compositionRefNodeIds?.length ?? 0);
  const atCapacity = totalRefs >= SHOT_REF_ASSET_LIMIT;

  const toggleCharacter = (id: string) => {
    const has = shot.characterRefs.includes(id);
    onPatch({ characterRefs: has ? shot.characterRefs.filter((c) => c !== id) : [...shot.characterRefs, id] });
  };

  const head = scene ? parseHeading(scene.heading) : null;
  const sceneLabel = scene?.locationRef ? null : (head?.location || null); // locationRef 标题在剧本 Tab 场块解析，这里只展示场景头地名兜底

  return (
    <div className="space-y-1 rounded-lg border border-line-soft bg-surface-deep/40 p-1.5" data-shot-refs>
      {/* 角色 */}
      <div className="flex flex-wrap items-center gap-1" data-shot-ref-group="characters">
        <span className="flex w-11 shrink-0 items-center gap-0.5 text-[9px] font-bold uppercase tracking-wider text-ink-floor"><Users className="size-2.5" />角色 {shot.characterRefs.length || ""}</span>
        {shot.characterRefs.map((id) => {
          const opt = characterOptions.find((o) => o.id === id);
          return (
            <button key={id} type="button" className="inline-flex items-center gap-1 rounded-full border border-violet-400/30 bg-violet-400/10 px-2 py-px text-[10px] font-bold text-violet-300 hover:bg-violet-400/20" onClick={() => toggleCharacter(id)} title="点击移除">
              @{opt?.label ?? id.slice(0, 8)} ×
            </button>
          );
        })}
        <Popover open={charOpen} onOpenChange={setCharOpen}>
          <PopoverTrigger render={<button type="button" className="grid size-5 place-items-center rounded-full border border-dashed border-line-strong text-[12px] leading-none text-ink-floor hover:border-violet-400/50 hover:text-violet-300" aria-label="添加角色引用" />} />
          <PopoverContent align="start" className="w-52 p-1.5">
            {atCapacity ? <p className="px-1 pb-1 text-[10px] font-bold text-amber-300" data-shot-refs-full>参考上限 {SHOT_REF_ASSET_LIMIT} 张</p> : null}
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
      {/* 构图（多选） */}
      <div className="flex flex-wrap items-center gap-1" data-shot-ref-group="compositions">
        <span className="flex w-11 shrink-0 items-center gap-0.5 text-[9px] font-bold uppercase tracking-wider text-ink-floor"><Camera className="size-2.5" />构图 {shot.compositionRefNodeIds?.length || ""}</span>
        <CompositionSlot value={shot.compositionRefNodeIds} imageOptions={compositionImages} directorCaptures={directorCaptures} onPatch={onPatch} atCapacity={atCapacity} />
      </div>
      {/* 场景（只读，编辑在剧本 Tab 场块；@ 形态 chip） */}
      <div className="flex flex-wrap items-center gap-1" data-shot-ref-group="scene">
        <span className="flex w-11 shrink-0 items-center gap-0.5 text-[9px] font-bold uppercase tracking-wider text-ink-floor"><MapPin className="size-2.5" />场景</span>
        <button type="button" className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-px text-[10px] font-bold ${sceneLabel ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : "border-line-soft bg-surface-hover text-ink-floor"}`} title="地点引用在「剧本」Tab 场块设置；勾选「作为画面参考」后计入参考上限" data-shot-ref-scene={sceneAsRef ? "reference" : "display"}>
          <span className="max-w-32 truncate">@{sceneLabel ?? (sceneAsRef ? "已挂参考" : "未设")}</span>
        </button>
      </div>
      {/* 风格（只读，编辑在剧本 Tab 资产条；@ 形态 chip） */}
      <div className="flex flex-wrap items-center gap-1" data-shot-ref-group="style">
        <span className="flex w-11 shrink-0 items-center gap-0.5 text-[9px] font-bold uppercase tracking-wider text-ink-floor"><Palette className="size-2.5" />风格</span>
        <button type="button" className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-px text-[10px] font-bold ${styleTitle ? "border-sky-400/30 bg-sky-400/10 text-sky-300" : "border-line-soft bg-surface-hover text-ink-floor"}`} title="风格来自画布风格引用或世界书；世界书部分在世界书 Tab 编辑" data-shot-ref-style={styleTitle ? "set" : "unset"}>
          <span className="max-w-48 truncate">@{styleTitle ?? "未设"}</span>
        </button>
      </div>
      {atCapacity ? <p className="text-[9px] leading-3 text-amber-300/80">参考上限 {SHOT_REF_ASSET_LIMIT} 张（角色+场景+构图）</p> : null}
    </div>
  );
}
