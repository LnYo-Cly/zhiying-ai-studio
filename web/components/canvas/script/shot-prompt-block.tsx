"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { composeShotPrompts } from "@/lib/zhiying/script-compose-prompts";
import type { StoryboardShot } from "@/lib/zhiying/workflow-types";
import { AtMentionAutocomplete, applyAtMention, atMentionQuery, filterAtMentionCandidates, type AtMentionCandidate } from "./at-mention-autocomplete";
import { useScriptPanelExtras } from "./script-panel-extras";

const NO_CANDIDATES: AtMentionCandidate[] = [];

/**
 * 高级折叠区的「生成提示词」区块（G5 透明化）：
 * 展示即将发送的完整 prompt（panel 组装传入；缺省本地自动组装近似值），
 * 可编辑「保存为自定义」写 shot.promptOverride / 「清除自定义」还原自动组装；
 * 未保存编辑标黄点。编辑中输入 @ 弹资产候选（名称+类型徽章，↑↓ Enter 或点选插入 `@名称 `）。
 * 「AI 润色」（Luma Enhance prompt 模式）：以当前编辑文本为 visual 单镜调 composeShotPrompts
 * 升级为电影级完整提示词，结果仅填入编辑区（不自动保存，满意再「保存为自定义」）。
 * 集成注记：projectId/sceneHeading/styleContext 由 panel（ScriptPanelExtras 或 prop 链）传入；
 * 本组件只做 prop 直传（最小路径），缺 projectId 时按钮隐藏（不可用态优于报错）。
 */
export function ShotPromptBlock({ shot, previewPrompt, onPatch, projectId, sceneHeading, styleContext }: {
  shot: StoryboardShot;
  /** panel 侧 buildShotSpawnInput(image) 组装的真实 prompt（含风格/场景/override）。 */
  previewPrompt?: string;
  onPatch: (patch: Partial<StoryboardShot>) => void;
  /** AI 润色：生成归属项目（缺省隐藏按钮）。 */
  projectId?: string;
  /** AI 润色：本镜所属场次的 scene heading 语境。 */
  sceneHeading?: string;
  /** AI 润色：风格语境（styleRef 标题 + 世界书风格句，panel 侧 buildStyleContext 产物）。 */
  styleContext?: string;
}) {
  const base = shot.promptOverride ?? previewPrompt ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? base;
  const dirty = draft != null && draft !== base;
  // @ 补全数据：panel extras context（角色/场景/构图/风格候选）
  const extras = useScriptPanelExtras();
  const candidates = extras.atMentionCandidates ?? NO_CANDIDATES;
  const [mention, setMention] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const hits = mention == null ? NO_CANDIDATES : filterAtMentionCandidates(candidates, mention);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  // 插入 @名称 后待恢复的光标位（setDraft 重渲染后消费一次）
  const caretAfterRef = useRef<number | null>(null);
  useEffect(() => {
    if (caretAfterRef.current == null) return;
    textareaRef.current?.setSelectionRange(caretAfterRef.current, caretAfterRef.current);
    caretAfterRef.current = null;
  });

  const pickMention = (candidate: AtMentionCandidate) => {
    const caret = textareaRef.current?.selectionStart ?? value.length;
    const next = applyAtMention(value, caret, candidate.label);
    setMention(null);
    setMentionIndex(0);
    caretAfterRef.current = next.caret;
    setDraft(next.text);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || mention == null || hits.length === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const dir = e.key === "ArrowDown" ? 1 : -1;
      setMentionIndex((i) => (i + dir + hits.length) % hits.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      pickMention(hits[mentionIndex % hits.length]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setMention(null);
    }
  };

  // AI 润色：单镜包装（以 textarea 当前值为 visual，含用户未保存的编辑）调 compose-prompts
  const [polishing, setPolishing] = useState(false);
  const polish = async () => {
    if (polishing || !projectId) return;
    setPolishing(true);
    try {
      const prompts = await composeShotPrompts(projectId, [{
        id: shot.id, number: shot.number, shotSize: shot.shotSize, cameraAngle: shot.cameraAngle,
        cameraMove: shot.cameraMove, focalLength: shot.focalLength, visual: value,
        lighting: shot.lighting, performance: shot.performance, dialogue: shot.dialogue,
        sfx: shot.sfx, durationSeconds: shot.durationSeconds,
      }], { styleContext, sceneHeading });
      const polished = prompts.get(shot.id) ?? "";
      if (polished.trim()) setDraft(polished); // 仅填入编辑区，不自动保存（diff 满意再存）
      else toast.add({ title: "润色失败：模型未返回内容，请重试", type: "error" });
    } catch (e) {
      toast.add({ title: `润色失败：${e instanceof Error ? e.message : "请重试"}`, type: "error" });
    } finally {
      setPolishing(false);
    }
  };

  return (
    <div data-shot-prompt-block>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-[11px] font-bold text-ink-muted">
          生成提示词
          {dirty ? <span className="size-1.5 rounded-full bg-amber-300" title="有未保存的编辑" data-shot-prompt-dirty /> : null}
          {shot.promptOverride ? <span className="rounded bg-amber-400/15 px-1 text-[9px] font-bold text-amber-300">自定义</span> : null}
        </span>
        <span className="flex items-center gap-1">
          {projectId ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-5 gap-1 px-1.5 text-[10px] text-ink-muted hover:text-ink"
              disabled={polishing || !value.trim()}
              title={value.trim() ? "以当前文本为基础，AI 升级为完整电影级提示词（不自动保存）" : "先填写画面描述再润色"}
              onClick={() => void polish()}
              data-shot-prompt-polish
            >
              {polishing ? <Loader2 className="size-3 animate-spin" /> : <Sparkles className="size-3" />}
              {polishing ? "润色中…" : "AI 润色"}
            </Button>
          ) : null}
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
        ref={textareaRef}
        value={value}
        onChange={(e) => {
          setDraft(e.target.value);
          setMention(atMentionQuery(e.target.value, e.target.selectionStart ?? e.target.value.length));
          setMentionIndex(0);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => setMention(null)}
        className="mt-1 h-20 w-full resize-y rounded bg-surface-input px-2 py-1.5 text-[11px] leading-4 text-ink-soft outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1"
        placeholder={previewPrompt ?? "（无画面描述）"}
        aria-label="生成提示词"
      />
      {mention != null && hits.length > 0 ? (
        <AtMentionAutocomplete candidates={hits} activeIndex={mentionIndex} onPick={pickMention} />
      ) : null}
      <p className="mt-0.5 text-[10px] leading-3.5 text-ink-floor">自定义保存后覆盖自动组装（画面与视频共用）；重拆镜头会自动清空。输入 @ 可点名角色/场景/构图/风格。</p>
    </div>
  );
}
