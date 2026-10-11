"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ShotSizeMoveSelector } from "@/components/canvas/script/shot-size-move-selector";
import { CAMERA_ANGLE_LABELS, FOCAL_LENGTH_OPTIONS } from "@/lib/zhiying/script-storyboard";
import type { StoryboardShot } from "@/lib/zhiying/workflow-types";

/**
 * 卡上分镜表镜行（v3 可编辑面：画面/时长/台词/音效/光线/表演行内改 +
 * 景别×运镜 popover（含电影感预设，与抽屉 ShotCard 同一件）+ 机位/焦距
 * 下拉（与抽屉 ShotAdvancedBlock 同族 ui/select）+ 删镜）。
 * 受控输入本地态 + 失焦/回车提交（下拉即时提交），外部 content 变化回合同步。
 */
type RowPatch = Partial<Pick<StoryboardShot, "visual" | "durationSeconds" | "dialogue" | "sfx" | "shotSize" | "cameraMove" | "cameraAngle" | "focalLength" | "lighting" | "performance">>;

export function ScriptShotRow({
  shot,
  onCommit,
  onDelete,
}: {
  shot: StoryboardShot;
  onCommit: (patch: RowPatch) => void;
  onDelete: () => void;
}) {
  const [visual, setVisual] = useState(shot.visual);
  const [duration, setDuration] = useState(String(shot.durationSeconds));
  const [dialogue, setDialogue] = useState(shot.dialogue);
  const [sfx, setSfx] = useState(shot.sfx);
  const [lighting, setLighting] = useState(shot.lighting ?? "");
  const [performance, setPerformance] = useState(shot.performance ?? "");
  useEffect(() => setVisual(shot.visual), [shot.visual]);
  useEffect(() => setDuration(String(shot.durationSeconds)), [shot.durationSeconds]);
  useEffect(() => setDialogue(shot.dialogue), [shot.dialogue]);
  useEffect(() => setSfx(shot.sfx), [shot.sfx]);
  useEffect(() => setLighting(shot.lighting ?? ""), [shot.lighting]);
  useEffect(() => setPerformance(shot.performance ?? ""), [shot.performance]);

  const commitVisual = () => {
    if (visual !== shot.visual) onCommit({ visual });
  };
  const commitDuration = () => {
    const value = Number(duration);
    if (Number.isFinite(value) && value > 0 && value !== shot.durationSeconds) onCommit({ durationSeconds: value });
    else setDuration(String(shot.durationSeconds));
  };
  const commitDialogue = () => {
    if (dialogue !== shot.dialogue) onCommit({ dialogue });
  };
  const commitSfx = () => {
    if (sfx !== shot.sfx) onCommit({ sfx });
  };
  const commitLighting = () => {
    if (lighting !== (shot.lighting ?? "")) onCommit({ lighting: lighting.trim() ? lighting : undefined });
  };
  const commitPerformance = () => {
    if (performance !== (shot.performance ?? "")) onCommit({ performance: performance.trim() ? performance : undefined });
  };

  return (
    <div className="border-b border-line-soft px-3 py-2 last:border-b-0" data-script-shot-row={shot.id}>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded bg-surface-node text-[11px] font-bold tabular-nums text-ink-muted">
          {shot.number}
        </span>
        <textarea
          value={visual}
          rows={2}
          placeholder="画面描述…"
          aria-label={`第 ${shot.number} 镜画面描述`}
          onChange={(event) => setVisual(event.target.value)}
          onBlur={commitVisual}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); (event.target as HTMLTextAreaElement).blur(); }
            if (event.key === "Escape") { setVisual(shot.visual); (event.target as HTMLTextAreaElement).blur(); }
          }}
          className="min-h-10 flex-1 resize-none bg-transparent text-[12px] leading-5 text-ink outline-none placeholder:text-ink-floor"
        />
        <span className="mt-0.5 shrink-0">
          <ShotSizeMoveSelector
            shotSize={shot.shotSize}
            cameraMove={shot.cameraMove}
            onChange={(size, move) => onCommit({ shotSize: size, cameraMove: move })}
            onPreset={(preset) => onCommit({
              cameraMove: preset.move as StoryboardShot["cameraMove"],
              performance: [shot.performance, preset.promptFragment].filter(Boolean).join("；") || undefined,
            })}
          />
        </span>
        <span className="mt-0.5 flex shrink-0 items-center gap-0.5" title="时长（秒）">
          <input
            value={duration}
            inputMode="decimal"
            aria-label={`第 ${shot.number} 镜时长秒数`}
            onChange={(event) => setDuration(event.target.value)}
            onBlur={commitDuration}
            onKeyDown={(event) => {
              if (event.key === "Enter") { event.preventDefault(); (event.target as HTMLInputElement).blur(); }
              if (event.key === "Escape") { setDuration(String(shot.durationSeconds)); (event.target as HTMLInputElement).blur(); }
            }}
            className="w-9 rounded bg-surface-node px-1 py-0.5 text-right text-[11px] tabular-nums text-ink outline-none"
          />
          <span className="text-[11px] text-ink-floor">s</span>
        </span>
        {shot.firstFrameNodeId ? (
          <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent-success" title="已有首帧" />
        ) : null}
        <button
          type="button"
          aria-label={`删除第 ${shot.number} 镜`}
          onClick={onDelete}
          className="mt-0.5 shrink-0 rounded p-1 text-ink-floor transition-colors hover:bg-surface-hover hover:text-ink"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-1 flex items-center gap-2 pl-7">
        <input
          value={dialogue}
          placeholder="台词…"
          aria-label={`第 ${shot.number} 镜台词`}
          onChange={(event) => setDialogue(event.target.value)}
          onBlur={commitDialogue}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); (event.target as HTMLInputElement).blur(); }
            if (event.key === "Escape") { setDialogue(shot.dialogue); (event.target as HTMLInputElement).blur(); }
          }}
          className="min-w-0 flex-1 rounded bg-surface-node px-1.5 py-1 text-[11px] text-ink outline-none placeholder:text-ink-floor"
        />
        <input
          value={sfx}
          placeholder="音效…"
          aria-label={`第 ${shot.number} 镜音效`}
          onChange={(event) => setSfx(event.target.value)}
          onBlur={commitSfx}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); (event.target as HTMLInputElement).blur(); }
            if (event.key === "Escape") { setSfx(shot.sfx); (event.target as HTMLInputElement).blur(); }
          }}
          className="min-w-0 flex-1 rounded bg-surface-node px-1.5 py-1 text-[11px] text-ink outline-none placeholder:text-ink-floor"
        />
      </div>
      <div className="mt-1 flex items-center gap-2 pl-7">
        <Select value={shot.cameraAngle} onValueChange={(v) => onCommit({ cameraAngle: v as StoryboardShot["cameraAngle"] })}>
          <SelectTrigger className="h-7 shrink-0 gap-1 rounded bg-surface-node px-1.5 text-[11px] text-ink-muted outline-none [&_svg]:size-3" aria-label={`第 ${shot.number} 镜机位`}><SelectValue>{(v: string | null) => (v && CAMERA_ANGLE_LABELS[v]) || "机位"}</SelectValue></SelectTrigger>
          <SelectContent>
            {Object.entries(CAMERA_ANGLE_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={shot.focalLength != null ? String(shot.focalLength) : "none"} onValueChange={(v) => onCommit({ focalLength: !v || v === "none" ? undefined : Number(v) })}>
          <SelectTrigger className="h-7 shrink-0 gap-1 rounded bg-surface-node px-1.5 text-[11px] text-ink-muted outline-none [&_svg]:size-3" aria-label={`第 ${shot.number} 镜焦距`}><SelectValue>{(v: string | null) => (v && v !== "none" ? `${v}mm` : "焦距…")}</SelectValue></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">焦距…</SelectItem>
            {FOCAL_LENGTH_OPTIONS.map((mm) => <SelectItem key={mm} value={String(mm)}>{mm}mm</SelectItem>)}
          </SelectContent>
        </Select>
        <input
          value={lighting}
          placeholder="光线…"
          aria-label={`第 ${shot.number} 镜光线`}
          onChange={(event) => setLighting(event.target.value)}
          onBlur={commitLighting}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); (event.target as HTMLInputElement).blur(); }
            if (event.key === "Escape") { setLighting(shot.lighting ?? ""); (event.target as HTMLInputElement).blur(); }
          }}
          className="min-w-0 flex-1 rounded bg-surface-node px-1.5 py-1 text-[11px] text-ink outline-none placeholder:text-ink-floor"
        />
        <input
          value={performance}
          placeholder="表演…"
          aria-label={`第 ${shot.number} 镜表演`}
          onChange={(event) => setPerformance(event.target.value)}
          onBlur={commitPerformance}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); (event.target as HTMLInputElement).blur(); }
            if (event.key === "Escape") { setPerformance(shot.performance ?? ""); (event.target as HTMLInputElement).blur(); }
          }}
          className="min-w-0 flex-1 rounded bg-surface-node px-1.5 py-1 text-[11px] text-ink outline-none placeholder:text-ink-floor"
        />
      </div>
    </div>
  );
}
