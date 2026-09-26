import { useCallback, useState, type Dispatch, type SetStateAction } from "react";

import { api } from "@/lib/auth/auth-client";
import { mergeBreakdown } from "@/lib/zhiying/script-storyboard";
import type { SceneSection, ScriptNodeContentV2, WorkflowNode } from "@/lib/zhiying/workflow-types";
import { applyCastAutomation, mapBreakdownScenes, type RawBreakdownScene } from "./script-panel-extras";
import type { ReferenceOption } from "./style-ref-slot";

/**
 * AI 拆镜 + 预审浮层落地（原 ScriptPanel 内联块迁出——panel 规模红线腾位）。
 * - runBreakdown(source) → POST /api/v1/script/generate（structured）→ review 场列表。
 * - confirmReview() → mergeBreakdown + Cast 自动化 → emit；随后经 onConfirmed 选落点 tab
 *   （拆镜结果有镜次 → 分镜；文档链第 1 集落场无镜次 → 剧本）。
 */
export function useScriptBreakdown(input: {
  content: ScriptNodeContentV2;
  emit: (next: ScriptNodeContentV2) => void;
  characterNodes: WorkflowNode[];
  referenceOptions: ReferenceOption[];
  /** 世界书风格句（拆镜上下文注入）。 */
  worldbookStyle?: string;
  scriptNodeId: string;
  /** 确认落地后切 tab（hasShots = 是否带镜次）。 */
  onConfirmed: (hasShots: boolean) => void;
}) {
  const { content, emit, characterNodes, referenceOptions, worldbookStyle, scriptNodeId, onConfirmed } = input;
  const [breakdownBusy, setBreakdownBusy] = useState(false);
  const [review, setReview] = useState<SceneSection[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runBreakdown = useCallback(async (source: string) => {
    if (!source.trim() || breakdownBusy) return;
    setBreakdownBusy(true);
    setError(null);
    try {
      const ctxNodes = characterNodes
        .filter((n) => content.scenes.some((s) => s.characterRefs.includes(n.id)))
        .map((n) => `${n.title}（${n.kind === "character" ? "角色" : "参考图"}）`)
        .join("、");
      // 拆镜注入增强：风格节点（标题+prompt 摘要 60 字）+ 世界书风格句 + 场 locationRef 节点标题
      const styleNode = content.styleRefNodeId ? referenceOptions.find((o) => o.id === content.styleRefNodeId) : undefined;
      const styleCtx = styleNode ? `风格参考（${styleNode.label}${styleNode.prompt ? `：${styleNode.prompt.slice(0, 60)}` : ""}）` : "";
      const worldbookCtx = worldbookStyle ? `风格：${worldbookStyle}` : "";
      const locationCtx = content.scenes
        .map((s) => (s.locationRef ? referenceOptions.find((o) => o.id === s.locationRef)?.label : undefined))
        .filter(Boolean)
        .map((label) => `场景地点：${label}`);
      const result = await api<{ scenes: RawBreakdownScene[] }>("/api/v1/script/generate", {
        method: "POST",
        body: { context: source, contextAssets: [ctxNodes, styleCtx, worldbookCtx, ...locationCtx].filter(Boolean).join("；"), structured: true },
      });
      if (!result.scenes?.length) throw new Error("拆镜返回为空");
      setReview(mapBreakdownScenes(result.scenes)); // cast → castNames（LLM 角色名，confirmReview 自动匹配用）
    } catch (e) {
      setError(e instanceof Error ? e.message : "拆镜失败，请重试");
    } finally {
      setBreakdownBusy(false);
    }
  }, [breakdownBusy, characterNodes, content.scenes, referenceOptions, worldbookStyle]);

  /** Cast 自动化（Boords Cast 模式）：确认时 castNames 自动匹配画布角色节点并入 characterRefs；
   *  未命中名自动建空 character 节点（不生成图、零积分）再挂引用，最后一次 emit。 */
  const confirmReview = useCallback(() => {
    if (!review) return;
    const merged = mergeBreakdown(content, review, { keepIds: true });
    const hasShots = merged.scenes.some((s) => s.shots.length > 0);
    setReview(null);
    void applyCastAutomation(merged, characterNodes, scriptNodeId).then(emit).then(() => onConfirmed(hasShots));
  }, [review, content, emit, characterNodes, scriptNodeId, onConfirmed]);

  return {
    breakdownBusy,
    error,
    review,
    setReview: setReview as Dispatch<SetStateAction<SceneSection[] | null>>,
    runBreakdown,
    confirmReview,
  };
}
