"use client";

import { useCallback, useRef, useState } from "react";
import { listComposerModels, getComposerSubmission } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { shotToImagePrompt, shotToVideoPrompt } from "@/lib/zhiying/script-storyboard";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";
import { toast } from "@/components/ui/toast";

/**
 * 分镜生成 hook：单镜首帧（image）/ 转视频（video, first-frame 模式）/ 台词配音（audio）
 * / 重 roll / 指令式局部修。复用 composer quote→submit→poller 链路（与打组运行同族）：
 * 结果 spawn 画布媒体节点 + result 边回挂由 onResultNode 回调驱动（panels 层）。
 */

export type ShotGenStatus = { shotId: string; kind: "image" | "video" | "audio"; submissionId: string }[];

/** 生成模态：image 首帧 / video 转视频 / audio 台词配音。 */
export type ShotGenKind = "image" | "video" | "audio";

/** 局部修指令式 prompt：只按指令改，源图已含构图，不拼全量 visual（避免引导重绘）。 */
export function buildLocalEditPrompt(instruction: string): string {
  return `仅按指令修改：${instruction}。其余画面内容、构图、主体与风格与源图保持一致`;
}

type Args = {
  /** 提交回调：写入节点 + 轮询接管（panels 层提供）。 */
  onSubmit: (draft: {
    nodeKind: ShotGenKind;
    prompt: string;
    sourceAssetIds?: string[];
    /** 构图参考资产（shot.compositionRefNodeId 解析，独立于角色 refs 透传）。 */
    compositionRefAssetIds?: string[];
    /** 场景参考资产（scene.locationRefAsReference 解析，角色之后构图之前并入）。 */
    sceneRefAssetId?: string;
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

/** 单镜/批量队列共用的 spawn 输入组装：prompt（场景/构图/风格注明）+ 源资产 + 首帧。
 * promptOverride 存在时 image/video 都用它（用户意图是控制画面）；audio 恒用台词。 */
export function buildShotSpawnInput(shot: StoryboardShot, scene: SceneSection | undefined, opts: {
  kind: ShotGenKind;
  assetIdOfNode: (nodeId: string) => string | undefined;
  /** video 首帧资产（承接上镜截帧）；缺省回落本镜 firstFrameNodeId。 */
  firstFrameAssetId?: string;
  /** 风格引用节点标题（image prompt 注入「风格参考：…」）。 */
  styleTitle?: string;
}) {
  if (opts.kind === "audio") {
    return { kind: "audio" as const, prompt: shot.dialogue, sourceAssetIds: [] as string[] };
  }
  // 场景参考（G7）：scene.locationRefAsReference 且地点节点有 assetId 时并入（角色之后、构图之前）
  const sceneRefAssetId = scene?.locationRefAsReference && scene.locationRef ? opts.assetIdOfNode(scene.locationRef) : undefined;
  // G16 构图多选：全部解析 assetId 整体透传 DTO（readScriptContent 已迁移旧单选）
  const compositionAssetIds = (shot.compositionRefNodeIds ?? (shot.compositionRefNodeId ? [shot.compositionRefNodeId] : []))
    .map(opts.assetIdOfNode).filter(Boolean) as string[];
  // 场景/构图/风格注明只进 image prompt；video 保持原 shotToVideoPrompt 形态
  const prompt = shot.promptOverride ?? (opts.kind === "image"
    ? shotToImagePrompt(shot, scene, { sceneRef: Boolean(sceneRefAssetId), compositionRef: shot.compositionRefNodeIds?.length ? true : shot.compositionRefNodeId, styleTitle: opts.styleTitle })
    : shotToVideoPrompt(shot, scene));
  return {
    kind: opts.kind,
    prompt,
    sourceAssetIds: shot.characterRefs.map(opts.assetIdOfNode).filter(Boolean) as string[],
    sceneRefAssetId: opts.kind === "image" ? sceneRefAssetId : undefined,
    compositionRefAssetIds: opts.kind === "image" ? compositionAssetIds : undefined,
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
    kind: ShotGenKind,
    opts?: { sourceAssetIds?: string[]; compositionRefAssetIds?: string[]; sceneRefAssetId?: string; firstFrameAssetId?: string; promptOverride?: string; preferGptImage?: boolean },
  ) => {
    if (inflightRef.current.has(shot.id)) return;
    inflightRef.current.add(shot.id);
    if (kind !== "audio") setPending((m) => ({ ...m, [shot.id]: kind }));
    try {
      let modelId: string | undefined;
      try {
        const models = await listComposerModels(kind);
        // G8（与扩图同法）：指令式局部修优先 gpt-image*（指令语义可靠）
        modelId = (opts?.preferGptImage ? models.find((m) => m.enabled && m.id.startsWith("gpt-image"))?.id : undefined)
          ?? models.find((m) => m.enabled)?.id;
        if (opts?.preferGptImage && !modelId?.startsWith("gpt-image")) toast.add({ title: "当前路由渠道可能不支持指令式修改，效果不保证" });
      } catch { /* 后端默认路由 */ }
      // audio 恒用台词（override 是画面提示词）；image/video：指令 > shot.promptOverride > 自动组装
      const prompt = kind === "audio" ? shot.dialogue
        : opts?.promptOverride ?? shot.promptOverride ?? (kind === "image"
          ? shotToImagePrompt(shot, scene, { sceneRef: Boolean(opts?.sceneRefAssetId), compositionRef: shot.compositionRefNodeIds?.length ? true : shot.compositionRefNodeId, styleTitle })
          : shotToVideoPrompt(shot, scene));
      const result = await onSubmit({
        nodeKind: kind,
        prompt,
        // video 不带角色源资产（首帧走 references；角色图列表是节点 id 不是资产 id）
        sourceAssetIds: kind === "audio" ? undefined : opts?.sourceAssetIds ?? (kind === "video" ? [] : shot.characterRefs),
        compositionRefAssetIds: kind === "image" ? opts?.compositionRefAssetIds : undefined,
        sceneRefAssetId: kind === "image" ? opts?.sceneRefAssetId : undefined,
        imageFirstFrameAssetId: kind === "video" ? opts?.firstFrameAssetId : undefined,
        generationType: kind === "video" ? "first-frame" : undefined,
        clientRequestId: makeRequestId(`shot_${kind}`),
        modelId,
      });
      return result;
    } finally {
      inflightRef.current.delete(shot.id);
      if (kind !== "audio") setPending((m) => { const n = { ...m }; delete n[shot.id]; return n; });
    }
  }, [onSubmit, styleTitle]);

  /** 指令式局部修：源图资产为源，只按指令改（G8 优先 gpt-image*）。 */
  const localEdit = useCallback((shot: StoryboardShot, sourceAssetIds: string[], instruction: string) =>
    buildAndSubmit(shot, undefined, "image", { promptOverride: buildLocalEditPrompt(instruction), preferGptImage: true, sourceAssetIds }), [buildAndSubmit]);

  const generateFirstFrame = useCallback((shot: StoryboardShot, scene?: SceneSection, spawn?: { sourceAssetIds?: string[]; compositionRefAssetIds?: string[]; sceneRefAssetId?: string }) =>
    buildAndSubmit(shot, scene, "image", spawn), [buildAndSubmit]);

  const generateVideo = useCallback((shot: StoryboardShot, scene: SceneSection | undefined, firstFrameAssetId?: string) =>
    buildAndSubmit(shot, scene, "video", { firstFrameAssetId }), [buildAndSubmit]);

  /** 台词配音（G2）：prompt=台词，audio 目录首个 enabled 模型，无图/视频参数。 */
  const generateVoice = useCallback((shot: StoryboardShot) => buildAndSubmit(shot, undefined, "audio"), [buildAndSubmit]);

  const reroll = generateFirstFrame;

  return { pending, generateFirstFrame, generateVideo, reroll, localEdit, generateVoice };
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
