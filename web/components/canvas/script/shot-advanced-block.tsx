"use client";

import type { StoryboardShot } from "@/lib/zhiying/workflow-types";
import { ShotPromptBlock } from "./shot-prompt-block";

/**
 * 镜头卡「高级」折叠区（G18 起独立组件）：生成提示词块 + 光线氛围/表演情绪
 * 两行指令输入（并入 image prompt）+ 与上一镜衔接。
 */
export function ShotAdvancedBlock({ shot, previewPrompt, onPatch }: {
  shot: StoryboardShot;
  /** panel 组装的真实完整 prompt；缺省本地近似组装（含场景头/参考注明）。 */
  previewPrompt?: string;
  onPatch: (patch: Partial<StoryboardShot>) => void;
}) {
  return (
    <div className="mt-1.5 space-y-1.5 rounded-lg bg-surface-deep/60 p-2" data-shot-advanced>
      <ShotPromptBlock shot={shot} previewPrompt={previewPrompt} onPatch={onPatch} />
      <label className="block text-[11px] text-ink-muted">
        光线氛围（并入提示词「光线：…」）
        <textarea
          value={shot.lighting ?? ""}
          onChange={(e) => onPatch({ lighting: e.target.value })}
          rows={1}
          className="mt-0.5 w-full resize-y rounded bg-surface-input px-2 py-1 text-[11px] leading-4 text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1"
          placeholder="如：侧逆光，霓虹反光"
          aria-label={`镜头 ${shot.number} 光线氛围`}
        />
      </label>
      <label className="block text-[11px] text-ink-muted">
        表演/情绪（并入提示词「表演：…」，空镜可空）
        <textarea
          value={shot.performance ?? ""}
          onChange={(e) => onPatch({ performance: e.target.value })}
          rows={1}
          className="mt-0.5 w-full resize-y rounded bg-surface-input px-2 py-1 text-[11px] leading-4 text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1"
          placeholder="如：压抑克制，手指颤抖"
          aria-label={`镜头 ${shot.number} 表演情绪`}
        />
      </label>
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
  );
}
