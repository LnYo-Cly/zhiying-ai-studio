"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { StoryboardShot } from "@/lib/zhiying/workflow-types";

/**
 * 高级折叠区的「生成提示词」区块（G5 透明化）：
 * 展示即将发送的完整 prompt（panel 组装传入；缺省本地自动组装近似值），
 * 可编辑「保存为自定义」写 shot.promptOverride / 「清除自定义」还原自动组装；
 * 未保存编辑标黄点。
 */
export function ShotPromptBlock({ shot, previewPrompt, onPatch }: {
  shot: StoryboardShot;
  /** panel 侧 buildShotSpawnInput(image) 组装的真实 prompt（含风格/场景/override）。 */
  previewPrompt?: string;
  onPatch: (patch: Partial<StoryboardShot>) => void;
}) {
  const base = shot.promptOverride ?? previewPrompt ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? base;
  const dirty = draft != null && draft !== base;

  return (
    <div data-shot-prompt-block>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-[11px] font-bold text-ink-muted">
          生成提示词
          {dirty ? <span className="size-1.5 rounded-full bg-amber-300" title="有未保存的编辑" data-shot-prompt-dirty /> : null}
          {shot.promptOverride ? <span className="rounded bg-amber-400/15 px-1 text-[9px] font-bold text-amber-300">自定义</span> : null}
        </span>
        <span className="flex items-center gap-1">
          {shot.promptOverride ? (
            <Button type="button" variant="ghost" size="sm" className="h-5 px-1.5 text-[10px] text-ink-floor hover:text-ink" onClick={() => { setDraft(null); onPatch({ promptOverride: undefined }); }}>
              清除自定义
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" className="h-5 px-1.5 text-[10px]" disabled={!dirty || !value.trim()} onClick={() => { onPatch({ promptOverride: value.trim() }); setDraft(null); }}>
            保存为自定义
          </Button>
        </span>
      </div>
      <textarea
        value={value}
        onChange={(e) => setDraft(e.target.value)}
        className="mt-1 h-20 w-full resize-y rounded bg-surface-input px-2 py-1.5 text-[11px] leading-4 text-ink-soft outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1"
        placeholder={previewPrompt ?? "（无画面描述）"}
        aria-label="生成提示词"
      />
      <p className="mt-0.5 text-[10px] leading-3.5 text-ink-floor">自定义保存后覆盖自动组装（首帧与视频共用）；重拆镜头会自动清空。</p>
    </div>
  );
}
