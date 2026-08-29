"use client";

import { extractLastFrame, uploadFrameAsset } from "@/lib/zhiying/video-frame";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";

/**
 * T2 视频生成模式（Popover 五模式，拆除「首帧中心主义」）：
 * - text-to-video 文生视频（无画面时的默认）
 * - first-frame 首帧驱动（有画面时的默认）
 * - first-last-frame 首尾帧（承接上镜：match-cut 自动截上镜视频尾帧）
 * - multi-reference 多图参考（角色+场景+构图全做 references）
 * - reference-video 参考视频（画布视频节点做 motion 参考）
 */

export type ShotVideoMode = "text-to-video" | "first-frame" | "first-last-frame" | "multi-reference" | "reference-video";

/** generateVideo 的 mode 入参（资产由 panel 侧解析后传入）。 */
export type ShotVideoModeInput = {
  mode: ShotVideoMode;
  firstFrameAssetId?: string;
  lastFrameAssetId?: string;
  /** multi-reference：角色+场景+构图资产集合。 */
  referenceAssetIds?: string[];
  /** reference-video：motion 参考视频资产。 */
  referenceVideoAssetId?: string;
};

export type VideoModeItem = {
  mode: ShotVideoMode;
  label: string;
  hint: string;
};

/** 菜单元数据（顺序即展示顺序）。 */
export const VIDEO_MODE_ITEMS: VideoModeItem[] = [
  { mode: "text-to-video", label: "文生视频", hint: "不用画面，按提示词直出" },
  { mode: "first-frame", label: "首帧驱动", hint: "用当前画面驱动运镜" },
  { mode: "first-last-frame", label: "首尾帧", hint: "承接上镜，自动截尾帧收尾" },
  { mode: "multi-reference", label: "多图参考", hint: "角色+场景+构图全参考" },
  { mode: "reference-video", label: "参考视频", hint: "选视频节点做运动参考" },
];

/** 首帧类（image→video）模式：画面已定，提示词只需描述运动（Runway Gen-4 官方指导）。 */
export function isImageDrivenVideoMode(mode: ShotVideoMode): boolean {
  return mode === "first-frame" || mode === "first-last-frame";
}

/** I2V 运动提示引导（提交后 toast；仅无自定义提示词时提示，避免噪音）。 */
export const FIRST_FRAME_MOTION_HINT = "首帧模式提示词建议侧重运动描述，如：她缓缓转头，风吹起头发";

/** 模式 → composer generationType（reference-video 无对应档，由 references.motion 路由）。 */
export function videoModeGenerationType(mode: ShotVideoMode): string | undefined {
  switch (mode) {
    case "reference-video": return undefined;
    default: return mode;
  }
}

type ShotMediaLookup = (shotId: string) => { nodeId: string; url?: string; kind: string; status: string }[];

type ResolveArgs = {
  shot: StoryboardShot;
  scene: SceneSection | undefined;
  mode: ShotVideoMode;
  /** reference-video 模式选中的视频节点。 */
  referenceVideoNodeId?: string;
  projectId?: string;
  /** 全场镜头（找上一镜）。 */
  allShots: StoryboardShot[];
  shotMedia: ShotMediaLookup;
  assetIdOfNode: (nodeId: string) => string | undefined;
};

export type ResolvedVideoMode = ShotVideoModeInput | { error: string };

/**
 * 模式资产解析（panel 侧调用，提交前完成）：
 * 首尾帧需要 match-cut + 上一镜终态视频 + 已保存项目；截帧/上传失败给自然语言 error。
 */
export async function resolveVideoModeAssets(args: ResolveArgs): Promise<ResolvedVideoMode> {
  const { shot, scene, mode, referenceVideoNodeId, projectId, allShots, shotMedia, assetIdOfNode } = args;
  if (mode === "text-to-video") return { mode };
  if (mode === "first-frame") {
    const firstFrameAssetId = shot.firstFrameNodeId ? assetIdOfNode(shot.firstFrameNodeId) : undefined;
    if (!firstFrameAssetId) return { error: "还没有可用画面：先生成画面，或改用文生视频" };
    return { mode, firstFrameAssetId };
  }
  if (mode === "first-last-frame") {
    if (shot.continuityFromPrev !== "match-cut") return { error: "首尾帧需要「与上一镜衔接」设为承接上镜（镜头卡高级区）" };
    const firstFrameAssetId = shot.firstFrameNodeId ? assetIdOfNode(shot.firstFrameNodeId) : undefined;
    if (!firstFrameAssetId) return { error: "还没有可用画面：先生成画面再串首尾帧" };
    const prev = allShots.find((s) => s.number === shot.number - 1);
    const prevUrl = prev ? shotMedia(prev.id).find((m) => m.kind === "video" && m.status === "success" && m.url)?.url : undefined;
    if (!projectId || !prevUrl) return { error: "上一镜还没有完成视频（或项目未保存），暂不能截尾帧" };
    try {
      const lastFrameAssetId = await uploadFrameAsset(projectId, await extractLastFrame(prevUrl), `尾帧-${shot.number}.png`);
      return { mode, firstFrameAssetId, lastFrameAssetId };
    } catch {
      return { error: "截取上镜尾帧失败，请稍后重试" };
    }
  }
  if (mode === "multi-reference") {
    const sceneRefAssetId = scene?.locationRefAsReference && scene.locationRef ? assetIdOfNode(scene.locationRef) : undefined;
    const compIds = shot.compositionRefNodeIds ?? (shot.compositionRefNodeId ? [shot.compositionRefNodeId] : []);
    const referenceAssetIds = [
      ...shot.characterRefs.map(assetIdOfNode),
      ...(sceneRefAssetId ? [sceneRefAssetId] : []),
      ...compIds.map(assetIdOfNode),
    ].filter(Boolean) as string[];
    if (!referenceAssetIds.length) return { error: "多图参考需要先在参考区挂角色/场景/构图" };
    return { mode, referenceAssetIds };
  }
  // reference-video
  const referenceVideoAssetId = referenceVideoNodeId ? assetIdOfNode(referenceVideoNodeId) : undefined;
  if (!referenceVideoAssetId) return { error: "参考视频缺少可用资产：请选择已生成的视频" };
  return { mode, referenceVideoAssetId };
}
