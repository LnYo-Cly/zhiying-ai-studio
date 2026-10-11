"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { CAMERA_MOVE_GLYPHS, SHOT_SIZE_LABELS } from "@/lib/zhiying/script-storyboard";
import type { StoryboardShot } from "@/lib/zhiying/workflow-types";

/**
 * 卡上分镜表镜行（v1 可编辑面：画面描述 + 时长 + 删镜；景别/运镜只读 chip，
 * 全列编辑在详情抽屉）。受控输入本地态 + 失焦/回车提交，外部 content 变化回合同步。
 */
export function ScriptShotRow({
  shot,
  onCommit,
  onDelete,
}: {
  shot: StoryboardShot;
  onCommit: (patch: Partial<Pick<StoryboardShot, "visual" | "durationSeconds">>) => void;
  onDelete: () => void;
}) {
  const [visual, setVisual] = useState(shot.visual);
  const [duration, setDuration] = useState(String(shot.durationSeconds));
  useEffect(() => setVisual(shot.visual), [shot.visual]);
  useEffect(() => setDuration(String(shot.durationSeconds)), [shot.durationSeconds]);

  const commitVisual = () => {
    if (visual !== shot.visual) onCommit({ visual });
  };
  const commitDuration = () => {
    const value = Number(duration);
    if (Number.isFinite(value) && value > 0 && value !== shot.durationSeconds) onCommit({ durationSeconds: value });
    else setDuration(String(shot.durationSeconds));
  };

  return (
    <div className="flex items-start gap-2 border-b border-line-soft px-3 py-2 last:border-b-0" data-script-shot-row={shot.id}>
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
      <span
        className="mt-0.5 shrink-0 rounded bg-surface-node px-1.5 py-0.5 text-[11px] text-ink-muted"
        title={`景别：${SHOT_SIZE_LABELS[shot.shotSize] ?? shot.shotSize} · 运镜：${CAMERA_MOVE_GLYPHS[shot.cameraMove] ?? ""}`}
      >
        {SHOT_SIZE_LABELS[shot.shotSize] ?? shot.shotSize}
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
  );
}
