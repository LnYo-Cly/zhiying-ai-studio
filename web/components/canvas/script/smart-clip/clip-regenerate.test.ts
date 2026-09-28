import assert from "node:assert/strict";
import { test } from "vitest";

import type { WorkflowDocument, WorkflowNode } from "@/lib/zhiying/workflow-model";
import { WORKFLOW_SCHEMA_VERSION } from "@/lib/zhiying/workflow-model";
import type { TimelineProject, TrackClip } from "./timeline-model";
import { smartClipContentWith } from "./film-timeline-store";
import { replaceClipMedia } from "./timeline-ops";
import {
  applyClipMediaReplacement, clipRegenerationDraft, findClipTimelineOwner,
  pendingClipRegenerations, settleClipRegenerations,
} from "./clip-regenerate";

function clip(patch: Partial<TrackClip> = {}): TrackClip {
  return {
    id: "clip_1", sourceNodeId: "node_video", assetId: "ast_old", srcUrl: "https://x/old.mp4",
    start: 0, inPoint: 1, outPoint: 5, transitionOut: "cut", transitionMs: 0,
    title: "镜头1", mediaType: "video", ...patch,
  };
}

function project(overrides: Partial<TimelineProject> = {}): TimelineProject {
  return {
    aspectRatio: "16:9", version: 2,
    tracks: [
      { id: "trk_v", kind: "video", name: "视频轨 1", muted: false, hidden: false, locked: false, clips: [clip()] },
    ],
    ...overrides,
  };
}

function nodeBase(id: string, kind: WorkflowNode["kind"]): WorkflowNode {
  return {
    id: id as WorkflowNode["id"], kind, title: id, subtitle: "", summary: "", detail: "",
    tags: [], metrics: [], actions: [], preview: { kind: "text" },
    box: { x: 0, y: 0, width: 240, height: 160 }, status: "success", config: {},
  };
}

function videoNode(patch: Partial<WorkflowNode> = {}): WorkflowNode {
  return {
    ...nodeBase("node_video", "video"),
    title: "雨中对峙",
    content: {
      kind: "video", videoUrl: "https://x/v1.mp4", assetIds: ["ast_v1"],
      prompt: "雨中对峙", model: "m_video", generationType: "text-to-video",
      settings: { ratio: "9:16", quality: "1080p", durationSeconds: 8, generateAudio: false },
      status: "success",
    },
    ...patch,
  };
}

function workflow(nodes: WorkflowNode[]): WorkflowDocument {
  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION, projectId: "proj_1", title: "t", prompt: "",
    updatedAt: "2026-01-01T00:00:00Z", nodes, edges: [],
  };
}

function clipNode(): WorkflowNode {
  return { ...nodeBase("node_clip", "smart-clip"), title: "成片 1", content: smartClipContentWith(project()) };
}

test("replaceClipMedia：只换媒体指针，时间窗/转场/标题保留；锁轨不动", () => {
  const next = replaceClipMedia(project(), "clip_1", { srcUrl: "https://x/new.mp4", assetId: "ast_new" });
  const hit = next.tracks[0].clips[0];
  assert.equal(hit.srcUrl, "https://x/new.mp4");
  assert.equal(hit.assetId, "ast_new");
  assert.equal(hit.inPoint, 1);
  assert.equal(hit.outPoint, 5);
  assert.equal(hit.transitionOut, "cut");
  const locked = project({ tracks: [{ ...project().tracks[0], locked: true }] });
  assert.equal(replaceClipMedia(locked, "clip_1", { srcUrl: "x" }), locked);
});

test("findClipTimelineOwner：按 clipId 反查持有它的成片节点", () => {
  const wf = workflow([videoNode(), clipNode()]);
  const owner = findClipTimelineOwner(wf, "clip_1");
  assert.equal(owner?.nodeId, "node_clip");
  assert.equal(owner?.clip.sourceNodeId, "node_video");
  assert.equal(findClipTimelineOwner(wf, "clip_none"), null);
});

test("clipRegenerationDraft：沿用来源节点参数，视频时长收窄到 clip 时长", () => {
  const wf = workflow([videoNode(), clipNode()]);
  const draft = clipRegenerationDraft(wf, wf.nodes[0], project().tracks[0].clips[0]);
  assert.ok(draft);
  assert.equal(draft.nodeId, "node_video");
  assert.equal(draft.modality, "video");
  assert.equal(draft.prompt, "雨中对峙");
  const video = draft.parameters.video as { durationSeconds: number; ratio: string; quality: string; generateAudio: boolean };
  assert.equal(video.durationSeconds, 4); // clip 1s→5s
  assert.equal(video.ratio, "9:16");
  assert.equal(video.quality, "1080p");
  assert.equal(video.generateAudio, false);
  // 时长钳制到 composer 域（≤10s）
  const longDraft = clipRegenerationDraft(wf, wf.nodes[0], clip({ inPoint: 0, outPoint: 30 }));
  assert.equal((longDraft?.parameters.video as { durationSeconds: number }).durationSeconds, 10);
  // 无提示词的视频节点 → 不可重生成
  const silent = videoNode({ content: { kind: "video", videoUrl: "u", assetIds: ["a"], status: "success" } });
  assert.equal(clipRegenerationDraft(wf, silent, clip()), null);
});

test("applyClipMediaReplacement：结果资产写回 clip，时间窗不动；非 smart-clip 工作区原样返回", () => {
  const wf = workflow([videoNode(), clipNode()]);
  const next = applyClipMediaReplacement(wf, "clip_1", { srcUrl: "https://x/regen.mp4", assetId: "ast_regen", mediaType: "video" });
  const clipNext = findClipTimelineOwner(next, "clip_1")?.clip;
  assert.equal(clipNext?.srcUrl, "https://x/regen.mp4");
  assert.equal(clipNext?.assetId, "ast_regen");
  assert.equal(clipNext?.start, 0);
  assert.equal(applyClipMediaReplacement(wf, "clip_x", { srcUrl: "u", assetId: "a", mediaType: "video" }), wf);
});

test("settleClipRegenerations：派生结果成功 → 回写 clip 并出账；失败 → 弃单提示", () => {
  const banners: string[] = [];
  const setBanner = (message: string) => { banners.push(message); };
  pendingClipRegenerations.set("sub_1", { clipId: "clip_1" });
  // 结果节点：submissionId 匹配 + 成功 + 有媒体
  const derived = videoNode({
    id: "node_video_new" as WorkflowNode["id"],
    content: { kind: "video", videoUrl: "https://x/regen.mp4", assetIds: ["ast_regen"], submissionId: "sub_1", status: "success" },
  });
  const withResult = workflow([videoNode(), clipNode(), derived]);
  let applied: WorkflowDocument | null = null;
  const setWorkflow = (fn: (wf: WorkflowDocument) => WorkflowDocument) => { applied = fn(withResult); return applied as never; };
  settleClipRegenerations(withResult, setWorkflow as never, setBanner);
  assert.equal(pendingClipRegenerations.has("sub_1"), false);
  assert.ok(applied);
  assert.equal(findClipTimelineOwner(applied, "clip_1")?.clip.srcUrl, "https://x/regen.mp4");
  assert.ok(banners[0]?.includes("已原位替换"));
  // 失败分支
  pendingClipRegenerations.set("sub_2", { clipId: "clip_1" });
  const failed = videoNode({
    id: "node_video_fail" as WorkflowNode["id"], status: "error",
    content: { kind: "video", submissionId: "sub_2", status: "failed" },
  });
  settleClipRegenerations(workflow([videoNode(), clipNode(), failed]), (() => undefined) as never, setBanner);
  assert.equal(pendingClipRegenerations.has("sub_2"), false);
  assert.ok(banners.some((m) => m.includes("重生成失败")));
  // 进行中 → 不出账
  pendingClipRegenerations.set("sub_3", { clipId: "clip_1" });
  const running = videoNode({
    id: "node_video_run" as WorkflowNode["id"], status: "generating",
    content: { kind: "video", submissionId: "sub_3", status: "running" },
  });
  settleClipRegenerations(workflow([videoNode(), clipNode(), running]), (() => undefined) as never, setBanner);
  assert.equal(pendingClipRegenerations.has("sub_3"), true);
  pendingClipRegenerations.clear();
});
