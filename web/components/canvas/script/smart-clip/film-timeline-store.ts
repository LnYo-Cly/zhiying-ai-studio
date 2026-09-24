import type { FilmAspectRatio } from "@/lib/zhiying/film-compile-api";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import { addWorkflowNode } from "@/lib/zhiying/workflow-node-factory";
import { getWorkflowVisibleNodes } from "@/lib/zhiying/workflow-model";
import type { NodeContent, WorkflowDocument, WorkflowNode, WorkflowNodeId, WorkflowPoint } from "@/lib/zhiying/workflow-types";
import { readScriptContent } from "@/lib/zhiying/script-storyboard";
import { connectedMediaInputs, filmAspectRatio, storyboardFilmRows } from "../film-tab-rows";
import { createTimelineFromRows, migrateTimelineDocument, storyboardRowsKey } from "./timeline-io";
import { toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";
import { addClipToTrack, createTrack, newClipId } from "./timeline-ops";
import {
  DEFAULT_CLIP_SECONDS, DEFAULT_DISSOLVE_MS, firstTrackOfKind, MIN_CLIP_SECONDS, roundTime, trackOf,
  type TimelineProject, type TrackClip,
} from "./timeline-model";

/**
 * 成片节点（kind=smart-clip）↔ 剪辑时间线的桥接：
 * - 一节点 = 一条时间线（多成片节点即多时间线）；timeline 存节点 content，
 *   写回经 handleNodeContentChange → prop-patch（协作/持久化沿用既有链路）。
 * - 初始化：故事板就绪镜序优先，无则连入节点的媒体输入兜底；写 storyboardKey
 *   结构指纹供「故事板已更新」提示比对。
 */

type SmartClipContent = Extract<NodeContent, { kind: "smart-clip" }>;

/** 工作区内全部成片时间线节点。 */
export function filmTimelineNodes(workflow: WorkflowDocument): WorkflowNode[] {
  return getWorkflowVisibleNodes(workflow).filter((node) => node.kind === "smart-clip");
}

/** 节点 content 里的时间线工程（v1 文档读出即迁移；坏文档返回 null）。 */
export function nodeTimeline(node: WorkflowNode): TimelineProject | null {
  const content = node.content;
  if (content?.kind !== "smart-clip" || content.timeline === undefined) return null;
  return migrateTimelineDocument(content.timeline);
}

export function nodeStoryboardKey(node: WorkflowNode): string | undefined {
  return node.content?.kind === "smart-clip" ? node.content.storyboardKey : undefined;
}

/** 节点 content 写回片段：保留既有字段，只换 timeline（storyboardKey 显式给才覆盖）。 */
export function smartClipContentWith(project: TimelineProject, existing?: NodeContent, storyboardKey?: string): SmartClipContent {
  return {
    ...(existing?.kind === "smart-clip" ? existing : { kind: "smart-clip" as const }),
    timeline: project,
    ...(storyboardKey !== undefined ? { storyboardKey } : {}),
  };
}

/** 空 v2 工程：video/audio/caption 三轨。 */
export function emptyTimelineProject(aspectRatio: FilmAspectRatio): TimelineProject {
  return { aspectRatio, tracks: [createTrack("video", "视频轨 1"), createTrack("audio", "音频轨 1"), createTrack("caption", "字幕轨 1")], version: 2 };
}

/**
 * 节点的时间线初始装配：故事板就绪镜序优先（带结构指纹）；
 * 无就绪镜时用连入该节点的媒体输入（视频/静帧按画布 x 序排进视频轨，音频落音频轨 t=0）。
 */
export function initTimelineForNode(workflow: WorkflowDocument, nodeId: WorkflowNodeId | undefined, aspectRatio: FilmAspectRatio): { project: TimelineProject; storyboardKey: string } {
  const rows = storyboardFilmRows(workflow);
  const storyboardKey = storyboardRowsKey(rows);
  if (rows.some((row) => row.ready && row.videoUrl && row.assetId)) {
    return { project: createTimelineFromRows(rows, aspectRatio), storyboardKey };
  }
  let project = emptyTimelineProject(aspectRatio);
  let cursor = 0;
  for (const input of nodeId ? connectedMediaInputs(workflow, nodeId) : []) {
    const duration = Math.max(MIN_CLIP_SECONDS, roundTime(input.durationSeconds ?? DEFAULT_CLIP_SECONDS));
    const clip: TrackClip = {
      id: newClipId(), sourceNodeId: input.nodeId, assetId: input.assetId ?? "", srcUrl: toBrowserAssetUrl(input.url),
      mediaType: input.kind === "video" ? "video" : input.kind,
      start: input.kind === "audio" ? 0 : roundTime(cursor),
      inPoint: 0, outPoint: duration,
      transitionOut: "cut", transitionMs: DEFAULT_DISSOLVE_MS, title: input.title,
      volume: input.kind === "audio" ? 1 : undefined,
    };
    const track = firstTrackOfKind(project, input.kind === "audio" ? "audio" : "video");
    if (track) project = addClipToTrack(project, track.id, clip);
    if (input.kind !== "audio") cursor += duration;
  }
  return { project, storyboardKey };
}

/** 工作区故事板画幅（首个带 scenes 的 script 节点；无则 16:9）。 */
export function storyboardAspectRatio(workflow: WorkflowDocument): FilmAspectRatio {
  const scriptNode = getWorkflowVisibleNodes(workflow).find((node) => node.kind === "script" && readScriptContent(node).scenes.length > 0);
  return scriptNode ? filmAspectRatio(readScriptContent(scriptNode)) : "16:9";
}

/** 新建成片节点：错位落在最右节点右侧，并初始化时间线 + 故事板指纹。 */
export function createFilmTimelineNode(workflow: WorkflowDocument, options?: { title?: string; aspectRatio?: FilmAspectRatio }): { workflow: WorkflowDocument; nodeId?: WorkflowNodeId } {
  const nodes = getWorkflowVisibleNodes(workflow);
  const position: WorkflowPoint = {
    x: nodes.reduce((right, node) => Math.max(right, node.box.x + node.box.width), 0) + 60,
    y: 160,
  };
  const init = initTimelineForNode(workflow, undefined, options?.aspectRatio ?? "16:9");
  const index = filmTimelineNodes(workflow).length + 1;
  const result = addWorkflowNode(workflow, "smart-clip", position, {
    title: options?.title ?? `成片 ${index}`,
    content: { kind: "smart-clip", timeline: init.project, storyboardKey: init.storyboardKey },
  });
  return { workflow: result.workflow, nodeId: result.nodeId };
}

// ---- 资产投递（资产板 → 时间线轨道） ----

export type DeliverableAsset = {
  assetId: string;
  mediaType: "video" | "image" | "audio";
  url: string;
  title: string;
  /** 来源画布节点（clip 溯源用；资产库引用图无节点则缺省） */
  sourceNodeId?: WorkflowNodeId;
  durationSeconds?: number;
};

/** assetId → 可投递资产：优先画布媒体节点（拿得到 sourceNodeId/URL），再回退资产库引用图。 */
export function resolveDeliverableAsset(workflow: WorkflowDocument, library: AssetLibrary | undefined, assetId: string): DeliverableAsset | null {
  const node = workflow.nodes.find((item) => {
    const c = item.content;
    if (!c || !("assetIds" in c) || !c.assetIds?.includes(assetId)) return false;
    if (c.kind === "video") return Boolean(c.videoUrl);
    if (c.kind === "image") return Boolean(c.url);
    if (c.kind === "audio") return Boolean(c.audioUrl);
    return false;
  });
  if (node?.content) {
    const c = node.content;
    if (c.kind === "video") return { assetId, mediaType: "video", url: c.videoUrl as string, title: node.title, sourceNodeId: node.id, durationSeconds: c.settings?.durationSeconds };
    if (c.kind === "image") return { assetId, mediaType: "image", url: c.url as string, title: node.title, sourceNodeId: node.id };
    if (c.kind === "audio") return { assetId, mediaType: "audio", url: c.audioUrl as string, title: node.title, sourceNodeId: node.id, durationSeconds: c.durationMs ? c.durationMs / 1000 : undefined };
  }
  const ref = library?.referenceImages.find((item) => item.id === assetId);
  // 资产库引用 id 是 ref_/frame_ 前缀的客户端合成 id；clip 需记后端真实 assetId，
  // 否则签名 URL 过期后按 ref_ 前缀重签会 404。
  if (ref?.uri) return { assetId: assetId.replace(/^(ref_|frame_)/, ""), mediaType: "image", url: toBrowserAssetUrl(ref.uri), title: ref.label };
  return null;
}

/** 投递落轨：音频→audio 轨，视频/静帧→video 轨；kind 不匹配或轨锁定返回 null（调用方给提示）。 */
export function deliverAssetToTimeline(project: TimelineProject, asset: DeliverableAsset, at: { trackId?: string; start: number }): TimelineProject | null {
  const kind = asset.mediaType === "audio" ? "audio" : "video";
  const track = at.trackId ? trackOf(project, at.trackId) : firstTrackOfKind(project, kind);
  if (!track || track.kind !== kind || track.locked) return null;
  const duration = Math.max(MIN_CLIP_SECONDS, roundTime(asset.durationSeconds ?? DEFAULT_CLIP_SECONDS));
  const clip: TrackClip = {
    id: newClipId(), sourceNodeId: asset.sourceNodeId, assetId: asset.assetId, srcUrl: asset.url,
    mediaType: asset.mediaType,
    start: Math.max(0, roundTime(at.start)), inPoint: 0, outPoint: duration,
    transitionOut: "cut", transitionMs: DEFAULT_DISSOLVE_MS, title: asset.title,
    volume: asset.mediaType === "audio" ? 1 : undefined,
  };
  return addClipToTrack(project, track.id, clip);
}
