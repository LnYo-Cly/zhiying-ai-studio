"use client";

import { useState } from "react";
import { Check, Clapperboard, ImagePlus, MoreHorizontal, RefreshCw, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  CAMERA_ANGLE_LABELS, CAMERA_MOVE_LABELS, FOCAL_LENGTH_OPTIONS, SHOT_SIZE_LABELS,
} from "@/lib/zhiying/script-storyboard";
import type { CameraAngle, CameraMove, SceneSection, ShotSize, StoryboardShot } from "@/lib/zhiying/workflow-types";
import type { ShotQueueStatus } from "@/components/create/hooks/use-shot-queue";
import { CompositionSlot, type CompositionImageOption, type DirectorCaptureOption } from "./composition-slot";

/** SelectValue 显示映射：值 → 触发器文案（50 → 50mm，none → 不设）。 */
const FOCAL_SELECT_ITEMS: Record<string, string> = {
  none: "不设",
  ...Object.fromEntries(FOCAL_LENGTH_OPTIONS.map((mm) => [String(mm), `${mm}mm`])),
};

/**
 * 分镜镜头卡片：常显字段（镜号/时长/首帧槽/画面/角色 chips/景别运镜/台词音效）+
 * 折叠高级（参考图/衔接）+ 卡片动作（生成首帧/转视频/重roll/局部修）+ 候选缩略条。
 */

export function ShotCard({
  shot,
  scene: _scene,
  characterOptions,
  compositionImages,
  directorCaptures,
  candidateThumbs,
  pending,
  queueStatus,
  onQueueRetry,
  onPatch,
  onGenerateFirstFrame,
  onGenerateVideo,
  onReroll,
  onLocalEdit,
  onSelectCandidate,
}: {
  shot: StoryboardShot;
  scene: SceneSection | undefined;
  /** 画布 character/image 节点（角色 chips 选择器数据源）。 */
  characterOptions: { id: string; label: string; previewUrl?: string }[];
  /** 构图参考候选：画布图片节点 + 各导演台截图。 */
  compositionImages: CompositionImageOption[];
  directorCaptures: DirectorCaptureOption[];
  /** 候选缩略条数据：result 边指向的画布媒体节点 [{nodeId, url}]。 */
  candidateThumbs: { nodeId: string; url: string }[];
  pending: "image" | "video" | undefined;
  /** 批量队列态（排队位次/进行中/失败重试）。 */
  queueStatus?: ShotQueueStatus;
  onQueueRetry?: () => void;
  onPatch: (patch: Partial<StoryboardShot>) => void;
  onGenerateFirstFrame: () => void;
  onGenerateVideo: () => void;
  onReroll: () => void;
  onLocalEdit: (instruction: string) => void;
  onSelectCandidate: (nodeId: string) => void;
}) {
  const [advanced, setAdvanced] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editText, setEditText] = useState("");
  const busy = pending != null || queueStatus?.phase === "queued" || queueStatus?.phase === "running";

  const toggleCharacter = (id: string) => {
    const has = shot.characterRefs.includes(id);
    onPatch({ characterRefs: has ? shot.characterRefs.filter((c) => c !== id) : [...shot.characterRefs, id] });
  };

  return (
    <article className={`rounded-xl border bg-surface-node/60 p-2.5 transition-colors ${busy ? "border-sky-400/40" : "border-line-soft hover:border-line"}`} data-shot-card={shot.id}>
      {/* 行 1：镜号 + 组合选择器 + 时长 */}
      <div className="mb-2 flex items-center gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-hover text-[11px] font-black tabular-nums text-ink" aria-label={`镜头 ${shot.number}`}>#{shot.number}</span>
        <ShotSelector
          shotSize={shot.shotSize} cameraAngle={shot.cameraAngle} cameraMove={shot.cameraMove}
          onChange={(size, angle, move) => onPatch({ shotSize: size, cameraAngle: angle, cameraMove: move })}
        />
        <Select
          items={FOCAL_SELECT_ITEMS}
          value={shot.focalLength != null ? String(shot.focalLength) : "none"}
          onValueChange={(next) => onPatch({ focalLength: !next || next === "none" ? undefined : Number(next) })}
        >
          <SelectTrigger size="sm" className="h-6 w-auto shrink-0 rounded-full border-line-strong bg-surface-hover/50 px-2 text-[11px] font-normal text-ink-soft hover:bg-surface-hover dark:bg-transparent dark:hover:bg-surface-hover" aria-label="焦距">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="min-w-20">
            <SelectItem value="none">不设</SelectItem>
            {FOCAL_LENGTH_OPTIONS.map((mm) => <SelectItem key={mm} value={String(mm)}>{mm}mm</SelectItem>)}
          </SelectContent>
        </Select>
        {queueStatus ? (
          queueStatus.phase === "failed" ? (
            <button type="button" className="inline-flex shrink-0 items-center gap-1 rounded-full border border-red-400/30 bg-red-400/10 px-2 py-0.5 text-[10px] font-bold text-red-300 hover:bg-red-400/20" onClick={onQueueRetry} data-shot-queue="failed">
              失败·重试
            </button>
          ) : (
            <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${queueStatus.phase === "running" ? "bg-sky-400/10 text-sky-300" : "bg-surface-hover text-ink-muted"}`} data-shot-queue={queueStatus.phase}>
              {queueStatus.phase === "running"
                ? <><span className="size-2.5 animate-spin rounded-full border-2 border-line border-t-sky-300" />生成中</>
                : <>排队 #{queueStatus.position}</>}
            </span>
          )
        ) : null}
        <div className="min-w-0 flex-1" />
        <label className="flex shrink-0 items-center gap-1 text-[11px] text-ink-muted">
          <input
            type="number" min={1} max={60} value={shot.durationSeconds}
            onChange={(e) => onPatch({ durationSeconds: Math.max(1, Math.min(60, Number(e.target.value) || 5)) })}
            className="w-11 rounded bg-surface-input px-1 py-0.5 text-right tabular-nums text-ink outline-none ring-line-strong focus:ring-1"
            aria-label="时长（秒）"
          />s
        </label>
      </div>

      <div className="flex gap-2.5">
        {/* 首帧槽 */}
        <div className="w-[72px] shrink-0">
          {busy ? (
            <div className="grid aspect-square w-full place-items-center rounded-lg bg-surface-deep" data-shot-frame-loading>
              <span className="size-5 animate-spin rounded-full border-2 border-line border-t-ink-soft" />
            </div>
          ) : shot.firstFrameNodeId ? (
            <button type="button" className="group relative aspect-square w-full overflow-hidden rounded-lg bg-surface-deep" onClick={onGenerateVideo} title="用此首帧生成视频">
                          <img src={candidateThumbs.find((t) => t.nodeId === shot.firstFrameNodeId)?.url ?? ""} alt={`镜头 ${shot.number} 首帧`} className="size-full object-cover" />
              <span className="absolute inset-0 grid place-items-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
                <Clapperboard className="size-5 text-white" />
              </span>
            </button>
          ) : (
            <button type="button" className="grid aspect-square w-full place-items-center gap-1 rounded-lg border border-dashed border-line-strong bg-surface-deep text-ink-floor transition hover:border-sky-400/50 hover:text-sky-300" onClick={onGenerateFirstFrame} title="生成首帧">
              <ImagePlus className="size-4" />
              <span className="text-[10px]">首帧</span>
            </button>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          {/* 画面描述 */}
          <textarea
            value={shot.visual}
            onChange={(e) => onPatch({ visual: e.target.value })}
            className="min-h-11 w-full resize-y rounded-lg bg-surface-input px-2 py-1.5 text-[12px] leading-5 text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1"
            placeholder="画面描述（景别构图、动作、氛围…）"
            aria-label={`镜头 ${shot.number} 画面`}
          />
          {/* 角色 chips */}
          <div className="flex flex-wrap items-center gap-1" data-shot-characters>
            {shot.characterRefs.map((id) => {
              const opt = characterOptions.find((o) => o.id === id);
              return (
                <button key={id} type="button" className="inline-flex items-center gap-1 rounded-full border border-violet-400/30 bg-violet-400/10 px-2 py-px text-[10px] font-bold text-violet-300 hover:bg-violet-400/20" onClick={() => toggleCharacter(id)} title="点击移除">
                  @{opt?.label ?? id.slice(0, 8)} ×
                </button>
              );
            })}
            <Popover>
              <PopoverTrigger render={<button type="button" className="grid size-5 place-items-center rounded-full border border-dashed border-line-strong text-[12px] leading-none text-ink-floor hover:border-violet-400/50 hover:text-violet-300" aria-label="添加角色引用">+</button>} />
              <PopoverContent align="start" className="w-52 p-1.5">
                <div className="max-h-52 overflow-y-auto">
                  {characterOptions.length === 0 ? <p className="px-2 py-3 text-center text-[11px] text-ink-floor">画布上暂无角色/图片节点</p> : characterOptions.map((o) => (
                    <button key={o.id} type="button" className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition hover:bg-surface-hover ${shot.characterRefs.includes(o.id) ? "text-violet-300" : "text-ink-soft"}`} onClick={() => toggleCharacter(o.id)}>
                      {shot.characterRefs.includes(o.id) ? <Check className="size-3 shrink-0" /> : <span className="size-3 shrink-0" />}
                      <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          </div>
          {/* 构图参考槽 */}
          <CompositionSlot value={shot.compositionRefNodeId} imageOptions={compositionImages} directorCaptures={directorCaptures} onPatch={onPatch} />
          {/* 台词 / 音效 */}
          <div className="flex gap-1.5">
            <input value={shot.dialogue} onChange={(e) => onPatch({ dialogue: e.target.value })} className="min-w-0 flex-1 rounded bg-transparent px-1.5 py-1 text-[11px] text-ink outline-none ring-line-soft placeholder:text-ink-floor hover:bg-surface-hover/40 focus:bg-surface-hover/60 focus:ring-1" placeholder="台词（可空）" aria-label="台词" />
            <input value={shot.sfx} onChange={(e) => onPatch({ sfx: e.target.value })} className="min-w-0 flex-[0.6] rounded bg-transparent px-1.5 py-1 text-[11px] text-ink-muted outline-none ring-line-soft placeholder:text-ink-floor hover:bg-surface-hover/40 focus:bg-surface-hover/60 focus:ring-1" placeholder="音效（可空）" aria-label="音效" />
          </div>
        </div>
      </div>

      {/* 候选缩略条 */}
      {candidateThumbs.length > 0 ? (
        <div className="mt-2 flex items-center gap-1 overflow-x-auto pb-0.5" data-shot-candidates>
          {candidateThumbs.map((t) => (
            <button key={t.nodeId} type="button" className={`relative size-9 shrink-0 overflow-hidden rounded-md ring-1 transition ${t.nodeId === shot.firstFrameNodeId ? "ring-2 ring-white/80" : "ring-white/15 hover:ring-white/40"}`} onClick={() => onSelectCandidate(t.nodeId)} title="设为首帧">
                          <img src={t.url} alt="" className="size-full object-cover" />
              {t.nodeId === shot.firstFrameNodeId ? <span className="absolute bottom-0 right-0 rounded-tl bg-white px-0.5 text-[7px] font-black text-black">帧</span> : null}
            </button>
          ))}
        </div>
      ) : null}

      {/* 动作行 */}
      <div className="mt-2 flex items-center gap-1">
        <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={busy} onClick={onGenerateFirstFrame}>
          <ImagePlus className="size-3" />首帧
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={busy || !shot.firstFrameNodeId} onClick={onGenerateVideo}>
          <Clapperboard className="size-3" />视频
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={busy} onClick={onReroll}>
          <RefreshCw className="size-3" />重roll
        </Button>
        <Popover open={editOpen} onOpenChange={setEditOpen}>
          <PopoverTrigger render={<Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={busy || !shot.firstFrameNodeId} />}>
            <Wand2 className="size-3" />局部修
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-2">
            <p className="mb-1.5 text-[11px] font-bold text-ink">指令式修改（保留源图，只改所述部分）</p>
            <textarea value={editText} onChange={(e) => setEditText(e.target.value)} className="h-16 w-full resize-none rounded bg-surface-input px-2 py-1.5 text-[12px] text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1" placeholder="如：背景换成暖灰色，人物不变" />
            <div className="mt-1.5 flex justify-end">
              <Button type="button" size="sm" className="h-6 px-2 text-[11px]" disabled={!editText.trim()} onClick={() => { onLocalEdit(editText.trim()); setEditText(""); setEditOpen(false); }}>执行</Button>
            </div>
          </PopoverContent>
        </Popover>
        <div className="min-w-0 flex-1" />
        <Button type="button" variant="ghost" size="icon-sm" aria-label="高级选项" onClick={() => setAdvanced((v) => !v)}>
          <MoreHorizontal className="size-3.5" />
        </Button>
      </div>

      {/* 折叠：高级 */}
      {advanced ? (
        <div className="mt-1.5 space-y-1.5 rounded-lg bg-surface-deep/60 p-2" data-shot-advanced>
          <label className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
            与上一镜衔接
            <select value={shot.continuityFromPrev ?? "cut"} onChange={(e) => onPatch({ continuityFromPrev: e.target.value as StoryboardShot["continuityFromPrev"] })} className="rounded bg-surface-input px-1.5 py-0.5 text-[11px] text-ink outline-none">
              <option value="cut">硬切</option>
              <option value="dissolve">叠化</option>
              <option value="match-cut">承接上镜</option>
            </select>
          </label>
          <p className="text-[10px] leading-4 text-ink-floor">首尾帧串联（用上一镜尾帧做本镜首帧参考）在批量生成时按「承接上镜」自动生效。</p>
        </div>
      ) : null}
    </article>
  );
}

/** 景别×机位×运镜 三列组合选择器（一个 Popover）。 */
function ShotSelector({ shotSize, cameraAngle, cameraMove, onChange }: {
  shotSize: ShotSize; cameraAngle: CameraAngle; cameraMove: CameraMove;
  onChange: (size: ShotSize, angle: CameraAngle, move: CameraMove) => void;
}) {
  const [open, setOpen] = useState(false);
  const Cell = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) => (
    <button type="button" className={`rounded px-1.5 py-1 text-[11px] transition ${active ? "bg-primary text-primary-foreground font-bold" : "text-ink-soft hover:bg-surface-hover"}`} onClick={onClick}>{children}</button>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<button type="button" className="flex items-center gap-1 rounded-full border border-line-strong bg-surface-hover/50 px-2.5 py-0.5 text-[11px] text-ink-soft hover:bg-surface-hover" aria-label="景别机位运镜" />}>
        {SHOT_SIZE_LABELS[shotSize]}·{CAMERA_ANGLE_LABELS[cameraAngle]}·{CAMERA_MOVE_LABELS[cameraMove]}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <div className="grid grid-cols-3 gap-3">
          {([["景别", SHOT_SIZE_LABELS, shotSize], ["机位", CAMERA_ANGLE_LABELS, cameraAngle], ["运镜", CAMERA_MOVE_LABELS, cameraMove]] as const).map(([title, labels, current]) => (
            <div key={title} className="flex flex-col gap-0.5">
              <span className="mb-0.5 text-[9px] font-bold uppercase tracking-wider text-ink-floor">{title}</span>
              {Object.entries(labels).map(([value, label]) => (
                <Cell key={value} active={current === value} onClick={() => onChange(
                  (title === "景别" ? value : shotSize) as ShotSize,
                  (title === "机位" ? value : cameraAngle) as CameraAngle,
                  (title === "运镜" ? value : cameraMove) as CameraMove,
                )}>{label}</Cell>
              ))}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
