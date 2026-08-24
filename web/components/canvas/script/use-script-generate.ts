"use client";

import { useCallback, useRef, useState } from "react";
import { listComposerModels, getComposerSubmission } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { shotToImagePrompt, shotToVideoPrompt } from "@/lib/zhiying/script-storyboard";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";

/**
 * 分镜生成 hook：单镜首帧（image）/ 转视频（video, first-frame 模式）/ 重 roll。
 * 复用 composer quote→submit→poller 链路（与打组运行同族）：
 * 结果 spawn 画布媒体节点 + result 边回挂由 onResultNode 回调驱动（panels 层）。
 */

export type ShotGenStatus = { shotId: string; kind: "image" | "video"; submissionId: string }[];

type Args = {
  /** 提交回调：写入节点 + 轮询接管（panels 层提供）。 */
  onSubmit: (draft: {
    nodeKind: "image" | "video";
    prompt: string;
    sourceAssetIds?: string[];
    imageFirstFrameAssetId?: string;
    generationType?: string;
    clientRequestId: string;
    modelId?: string;
  }) => Promise<ComposerSubmission | null>;
};

function makeRequestId(prefix: string) {
  return `${prefix}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`;
}

export function useScriptGenerate({ onSubmit }: Args) {
  const [pending, setPending] = useState<Record<string, "image" | "video">>({});
  const inflightRef = useRef(new Set<string>());

  const buildAndSubmit = useCallback(async (
    shot: StoryboardShot,
    scene: SceneSection | undefined,
    kind: "image" | "video",
    opts?: { sourceAssetIds?: string[]; firstFrameAssetId?: string },
  ) => {
    if (inflightRef.current.has(shot.id)) return;
    inflightRef.current.add(shot.id);
    setPending((m) => ({ ...m, [shot.id]: kind }));
    try {
      let modelId: string | undefined;
      try {
        const models = await listComposerModels(kind);
        modelId = models.find((m) => m.enabled)?.id;
      } catch { /* 后端默认路由 */ }
      const prompt = kind === "image" ? shotToImagePrompt(shot, scene) : shotToVideoPrompt(shot, scene);
      const result = await onSubmit({
        nodeKind: kind,
        prompt,
        sourceAssetIds: kind === "image" ? opts?.sourceAssetIds ?? shot.characterRefs : shot.characterRefs,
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
  }, [onSubmit]);

  const generateFirstFrame = useCallback((shot: StoryboardShot, scene?: SceneSection, sourceAssetIds?: string[]) =>
    buildAndSubmit(shot, scene, "image", { sourceAssetIds }), [buildAndSubmit]);

  const generateVideo = useCallback((shot: StoryboardShot, scene: SceneSection | undefined, firstFrameAssetId?: string) =>
    buildAndSubmit(shot, scene, "video", { firstFrameAssetId }), [buildAndSubmit]);

  const reroll = generateFirstFrame;

  return { pending, generateFirstFrame, generateVideo, reroll };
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

/** quote 校验（预审后批量前提示积分）。 */
export async function quoteShot(prompt: string, kind: "image" | "video", modelId?: string) {
  const { quoteComposer } = await import("@/lib/zhiying/studio-agent/composer-client");
  const models = modelId ? [] : await listComposerModels(kind).catch(() => []);
  const resolved = modelId ?? models.find((m) => m.enabled)?.id;
  return quoteComposer({
    schemaVersion: "1", projectId: "quote", nodeId: "quote", nodeKind: kind, modality: kind,
    operation: "generate", prompt, references: [], modelId: resolved,
    parameters: {}, clientRequestId: makeRequestId("quote"),
  });
}
