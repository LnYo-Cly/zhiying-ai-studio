"use client";

import { useCallback, useRef, useState } from "react";
import { listComposerModels, getComposerSubmission } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { shotToImagePrompt, shotToVideoPrompt } from "@/lib/zhiying/script-storyboard";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";
import { toast } from "@/components/ui/toast";

/**
 * 分镜生成 hook：单镜首帧（image）/ 转视频（video, first-frame 模式）/ 重 roll / 指令式局部修。
 * 复用 composer quote→submit→poller 链路（与打组运行同族）：
 * 结果 spawn 画布媒体节点 + result 边回挂由 onResultNode 回调驱动（panels 层）。
 */

export type ShotGenStatus = { shotId: string; kind: "image" | "video"; submissionId: string }[];

/** 局部修指令式 prompt：只按指令改，源图已含构图，不拼全量 visual（避免引导重绘）。 */
export function buildLocalEditPrompt(instruction: string): string {
  return `仅按指令修改：${instruction}。其余画面内容、构图、主体与风格与源图保持一致`;
}

type Args = {
  /** 提交回调：写入节点 + 轮询接管（panels 层提供）。 */
  onSubmit: (draft: {
    nodeKind: "image" | "video";
    prompt: string;
    sourceAssetIds?: string[];
    /** 构图参考资产（shot.compositionRefNodeId 解析，独立于角色 refs 透传）。 */
    compositionRefAssetId?: string;
    imageFirstFrameAssetId?: string;
    generationType?: string;
    clientRequestId: string;
    modelId?: string;
  }) => Promise<ComposerSubmission | null>;
  /** 风格引用节点标题（首帧 prompt 注入「风格参考：…」，风格 asset 不进 sourceAssetIds）。 */
  styleTitle?: string;
};

function makeRequestId(prefix: string) {
  return `${prefix}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`;
}

/** 单镜/批量队列共用的 spawn 输入组装：prompt（构图/风格注明）+ 源资产 + 首帧。 */
export function buildShotSpawnInput(shot: StoryboardShot, scene: SceneSection | undefined, opts: {
  kind: "image" | "video";
  assetIdOfNode: (nodeId: string) => string | undefined;
  /** video 首帧资产（承接上镜截帧）；缺省回落本镜 firstFrameNodeId。 */
  firstFrameAssetId?: string;
  /** 风格引用节点标题（image prompt 注入「风格参考：…」）。 */
  styleTitle?: string;
}) {
  const compositionRefAssetId = shot.compositionRefNodeId ? opts.assetIdOfNode(shot.compositionRefNodeId) : undefined;
  return {
    kind: opts.kind,
    prompt: opts.kind === "image"
      ? shotToImagePrompt(shot, scene, { compositionRef: shot.compositionRefNodeId, styleTitle: opts.styleTitle })
      : shotToVideoPrompt(shot, scene),
    sourceAssetIds: shot.characterRefs.map(opts.assetIdOfNode).filter(Boolean) as string[],
    compositionRefAssetId: opts.kind === "image" ? compositionRefAssetId : undefined,
    firstFrameAssetId: opts.kind === "video"
      ? opts.firstFrameAssetId ?? (shot.firstFrameNodeId ? opts.assetIdOfNode(shot.firstFrameNodeId) : undefined)
      : undefined,
    generationType: opts.kind === "video" ? "first-frame" : undefined,
  };
}

export function useScriptGenerate({ onSubmit, styleTitle }: Args) {
  const [pending, setPending] = useState<Record<string, "image" | "video">>({});
  const inflightRef = useRef(new Set<string>());

  const buildAndSubmit = useCallback(async (
    shot: StoryboardShot,
    scene: SceneSection | undefined,
    kind: "image" | "video",
    opts?: { sourceAssetIds?: string[]; compositionRefAssetId?: string; firstFrameAssetId?: string; promptOverride?: string; preferGptImage?: boolean },
  ) => {
    if (inflightRef.current.has(shot.id)) return;
    inflightRef.current.add(shot.id);
    setPending((m) => ({ ...m, [shot.id]: kind }));
    try {
      let modelId: string | undefined;
      try {
        const models = await listComposerModels(kind);
        // G8（与扩图同法）：指令式局部修优先 gpt-image*（指令语义可靠）
        modelId = (opts?.preferGptImage ? models.find((m) => m.enabled && m.id.startsWith("gpt-image"))?.id : undefined)
          ?? models.find((m) => m.enabled)?.id;
        if (opts?.preferGptImage && !modelId?.startsWith("gpt-image")) toast.add({ title: "当前路由渠道可能不支持指令式修改，效果不保证" });
      } catch { /* 后端默认路由 */ }
      // 构图参考有值时 prompt 注入「构图与站位参考…」注明（仅首帧/重roll 即 image 链路）
      const prompt = opts?.promptOverride ?? (kind === "image"
        ? shotToImagePrompt(shot, scene, { compositionRef: shot.compositionRefNodeId, styleTitle })
        : shotToVideoPrompt(shot, scene));
      const result = await onSubmit({
        nodeKind: kind,
        prompt,
        sourceAssetIds: kind === "image" ? opts?.sourceAssetIds ?? shot.characterRefs : shot.characterRefs,
        compositionRefAssetId: kind === "image" ? opts?.compositionRefAssetId : undefined,
        imageFirstFrameAssetId: kind === "video" ? opts?.firstFrameAssetId : undefined,
        generationType: kind === "video" ? "first-frame" : undefined,
        clientRequestId: makeRequestId(`shot_${kind}`),
        modelId,
      });
      return result;
    } finally {
      inflightRef.current.delete(shot.id);
      setPending((m) => { const n = { ...m }; delete n[shot.id]; return n; });
    }
  }, [onSubmit, styleTitle]);

  /** 指令式局部修：源图资产为源，只按指令改（G8 优先 gpt-image*）。 */
  const localEdit = useCallback((shot: StoryboardShot, sourceAssetIds: string[], instruction: string) =>
    buildAndSubmit(shot, undefined, "image", { promptOverride: buildLocalEditPrompt(instruction), preferGptImage: true, sourceAssetIds }), [buildAndSubmit]);

  const generateFirstFrame = useCallback((shot: StoryboardShot, scene?: SceneSection, sourceAssetIds?: string[], compositionRefAssetId?: string) =>
    buildAndSubmit(shot, scene, "image", { sourceAssetIds, compositionRefAssetId }), [buildAndSubmit]);

  const generateVideo = useCallback((shot: StoryboardShot, scene: SceneSection | undefined, firstFrameAssetId?: string) =>
    buildAndSubmit(shot, scene, "video", { firstFrameAssetId }), [buildAndSubmit]);

  const reroll = generateFirstFrame;

  return { pending, generateFirstFrame, generateVideo, reroll, localEdit };
}

/** 轮询直到终态（预审/批量场景用；单镜依赖画布节点 shimmer 即可）。 */
export async function awaitSubmission(submissionId: string, onTick?: (s: ComposerSubmission) => void): Promise<ComposerSubmission> {
  for (let i = 0; i < 200; i++) {
    const s = await getComposerSubmission(submissionId);
    onTick?.(s);
    if (s.status !== "queued" && s.status !== "running") return s;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("生成超时");
}

/** quote 不落节点，nodeId 仅需满足唯一性。 */
const scriptQuoteNodeId = "shot_quote";

/** quote 校验（预审后批量前提示积分）。projectId 必须是真实项目（后端校验归属，占位串会被拒）。 */
export async function quoteShot(prompt: string, kind: "image" | "video", projectId: string, modelId?: string) {
  const { quoteComposer } = await import("@/lib/zhiying/studio-agent/composer-client");
  const models = modelId ? [] : await listComposerModels(kind).catch(() => []);
  const resolved = modelId ?? models.find((m) => m.enabled)?.id;
  return quoteComposer({
    schemaVersion: "1", projectId, nodeId: scriptQuoteNodeId, nodeKind: kind, modality: kind,
    operation: "generate", prompt, references: [], modelId: resolved,
    parameters: {}, clientRequestId: makeRequestId("quote"),
  });
}
