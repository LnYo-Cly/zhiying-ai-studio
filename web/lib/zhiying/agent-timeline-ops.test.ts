import assert from "node:assert/strict";
import { test } from "vitest";

import { buildWorkspaceOpsFromAgent } from "@/components/create/canvas/agent-workspace-ops";
import { nodeTimeline } from "@/components/canvas/script/smart-clip/film-timeline-store";
import { clipEnd, findClip, trackOf, type TimelineProject, type TrackClip } from "@/components/canvas/script/smart-clip/timeline-model";
import { addClipToTrack, createTrack } from "@/components/canvas/script/smart-clip/timeline-ops";
import { isTimelineAgentOpKind, planTimelineWorkspaceOp, TIMELINE_AGENT_OP_KINDS } from "./agent-timeline-ops";
import type { AgentOperation } from "./agent-operation-model";
import { applyWorkspaceOps, type WorkspaceSnapshot } from "./workspace-ops";
import { addWorkflowNode, createSeedWorkflow, getWorkflowNode, type WorkflowDocument, type WorkflowNodeId } from "./workflow-model";
import { createDefaultWorldbook } from "./worldbook-model";

const clip = (patch: Partial<TrackClip> & Pick<TrackClip, "id" | "start" | "inPoint" | "outPoint">): TrackClip => ({
  assetId: "ast_1",
  srcUrl: "https://storage/a.mp4",
  transitionOut: "cut",
  transitionMs: 500,
  title: patch.id,
  ...patch,
});

/** 16:9 工程：视频轨 clip_a[0,4) + clip_b[4,7)，音频轨空，字幕轨空。 */
function fixtureProject(): TimelineProject {
  let project: TimelineProject = { aspectRatio: "16:9", tracks: [createTrack("video", "视频轨 1"), createTrack("audio", "音频轨 1"), createTrack("caption", "字幕轨 1")], version: 2 };
  project = addClipToTrack(project, project.tracks[0].id, clip({ id: "clip_a", start: 0, inPoint: 0, outPoint: 4 }));
  project = addClipToTrack(project, project.tracks[0].id, clip({ id: "clip_b", start: 4, inPoint: 0, outPoint: 3 }));
  return project;
}

function fixture(): { snapshot: WorkspaceSnapshot; nodeId: WorkflowNodeId; videoTrackId: string; captionTrackId: string } {
  const project = fixtureProject();
  const seed = createSeedWorkflow("timeline bridge");
  const added = addWorkflowNode(seed, "smart-clip", { x: 900, y: 160 }, {
    title: "成片 1",
    content: { kind: "smart-clip", timeline: project, storyboardKey: "sb_key_1" },
  });
  const workflow: WorkflowDocument = added.workflow;
  return {
    snapshot: { workflow, worldbook: createDefaultWorldbook(workflow.projectId) },
    nodeId: added.nodeId!,
    videoTrackId: project.tracks[0].id,
    captionTrackId: project.tracks[2].id,
  };
}

// timeline.* kind 尚未进 AgentOperationKind 联合（后端词表由另一 agent 落地）；这里经 string 宽化按契约直喂。
const op = (kind: string, payload: Record<string, unknown>, targetNodeId?: WorkflowNodeId): AgentOperation => ({
  id: `op_${kind}_${Math.random().toString(36).slice(2, 6)}`,
  kind: kind as AgentOperation["kind"],
  title: kind,
  summary: `${kind} 测试`,
  targetNodeId,
  payload,
  confirmRequired: false,
});

const appliedTimeline = (snapshot: WorkspaceSnapshot, ops: ReturnType<typeof buildWorkspaceOpsFromAgent>["ops"], nodeId: WorkflowNodeId) =>
  nodeTimeline(getWorkflowNode(applyWorkspaceOps(snapshot, ops).workflow, nodeId)!)!;

test("词表覆盖约定的 8 个 timeline.* kind", () => {
  assert.deepEqual([...TIMELINE_AGENT_OP_KINDS], [
    "timeline.split", "timeline.trim", "timeline.removeClips", "timeline.moveClip",
    "timeline.duplicateClips", "timeline.updateClip", "timeline.addCaption", "timeline.setTrackFlag",
  ]);
  for (const kind of TIMELINE_AGENT_OP_KINDS) assert.ok(isTimelineAgentOpKind(kind));
  assert.ok(!isTimelineAgentOpKind("update-node"));
});

test("timeline.split 在 at 处劈切 clip；缺 at 跳过", () => {
  const { snapshot, nodeId } = fixture();
  const planned = buildWorkspaceOpsFromAgent([op("timeline.split", { at: 2 }, nodeId)], snapshot, null, () => "");
  assert.equal(planned.ops.length, 1);
  assert.equal(planned.skipped, 0);
  const timeline = appliedTimeline(snapshot, planned.ops, nodeId);
  const video = trackOf(timeline, timeline.tracks[0].id)!;
  assert.equal(video.clips.length, 3);
  assert.equal(video.clips[0].outPoint, 2);
  assert.equal(video.clips[1].start, 2);
  // 产出即 update-node：content 由 smartClipContentWith 整体写回
  const update = planned.ops[0];
  assert.equal(update.kind, "update-node");
  assert.equal(update.kind === "update-node" ? update.nodeId : undefined, nodeId);
  assert.ok(update.kind === "update-node" && update.content?.kind === "smart-clip");

  const bad = buildWorkspaceOpsFromAgent([op("timeline.split", {}, nodeId)], snapshot, null, () => "");
  assert.equal(bad.ops.length, 0);
  assert.equal(bad.skipped, 1);
});

test("timeline.split 的 clipIds 限定劈切范围；引用未知 clip 整条跳过", () => {
  const { snapshot, nodeId } = fixture();
  const planned = planTimelineWorkspaceOp(op("timeline.split", { nodeId, at: 2, clipIds: ["clip_b"] }), snapshot.workflow, new Map());
  assert.equal(planned, null, "clip_b 不在 t=2 → 限定集不命中则不切");
  const hit = planTimelineWorkspaceOp(op("timeline.split", { nodeId, at: 2, clipIds: ["clip_a"] }), snapshot.workflow, new Map());
  assert.ok(hit);
  assert.equal(findClip(hit!.project, "clip_a")!.clip.outPoint, 2);
  assert.equal(planTimelineWorkspaceOp(op("timeline.split", { nodeId, at: 2, clipIds: ["ghost"] }), snapshot.workflow, new Map()), null);
});

test("timeline.trim 改 outPoint；未知 clipId 跳过", () => {
  const { snapshot, nodeId } = fixture();
  const planned = planTimelineWorkspaceOp(op("timeline.trim", { nodeId, clipId: "clip_b", outPoint: 2 }), snapshot.workflow, new Map());
  assert.ok(planned);
  assert.equal(findClip(planned.project, "clip_b")!.clip.outPoint, 2);
  assert.equal(planTimelineWorkspaceOp(op("timeline.trim", { nodeId, clipId: "ghost", outPoint: 2 }), snapshot.workflow, new Map()), null);
  assert.equal(planTimelineWorkspaceOp(op("timeline.trim", { nodeId, clipId: "clip_b" }), snapshot.workflow, new Map()), null, "空补丁跳过");
  assert.equal(planTimelineWorkspaceOp(op("timeline.trim", { nodeId, clipId: "clip_b", outPoint: "x" }), snapshot.workflow, new Map()), null, "非有限数值跳过");
});

test("timeline.removeClips 删 clip；引用不存在的 id 整条跳过", () => {
  const { snapshot, nodeId } = fixture();
  const planned = planTimelineWorkspaceOp(op("timeline.removeClips", { nodeId, clipIds: ["clip_a"] }), snapshot.workflow, new Map());
  assert.ok(planned);
  assert.equal(findClip(planned.project, "clip_a"), null);
  assert.equal(findClip(planned.project, "clip_b")!.clip.id, "clip_b");
  assert.equal(planTimelineWorkspaceOp(op("timeline.removeClips", { nodeId, clipIds: ["clip_a", "ghost"] }), snapshot.workflow, new Map()), null);
  assert.equal(planTimelineWorkspaceOp(op("timeline.removeClips", { nodeId }), snapshot.workflow, new Map()), null, "无 id 跳过");
});

test("timeline.moveClip 绝对落位；start 缺失/非有限跳过", () => {
  const { snapshot, nodeId } = fixture();
  const planned = planTimelineWorkspaceOp(op("timeline.moveClip", { nodeId, clipId: "clip_a", start: 8 }), snapshot.workflow, new Map());
  assert.ok(planned);
  assert.equal(findClip(planned.project, "clip_a")!.clip.start, 8);
  assert.equal(planTimelineWorkspaceOp(op("timeline.moveClip", { nodeId, clipId: "clip_a" }), snapshot.workflow, new Map()), null);
  assert.equal(planTimelineWorkspaceOp(op("timeline.moveClip", { nodeId, clipId: "clip_a", start: Number.NaN }), snapshot.workflow, new Map()), null);
});

test("timeline.duplicateClips 克隆偏移落位；缺 dtSeconds 跳过", () => {
  const { snapshot, nodeId } = fixture();
  const planned = planTimelineWorkspaceOp(op("timeline.duplicateClips", { nodeId, clipIds: ["clip_a"], dtSeconds: 8 }), snapshot.workflow, new Map());
  assert.ok(planned);
  const video = trackOf(planned.project, planned.project.tracks[0].id)!;
  assert.equal(video.clips.length, 3);
  const copy = video.clips.find((c) => c.id !== "clip_a" && c.id !== "clip_b")!;
  assert.equal(copy.start, 8);
  assert.equal(planTimelineWorkspaceOp(op("timeline.duplicateClips", { nodeId, clipIds: ["clip_a"] }), snapshot.workflow, new Map()), null);
});

test("timeline.updateClip 改标题/文本；空补丁跳过", () => {
  const { snapshot, nodeId } = fixture();
  const planned = planTimelineWorkspaceOp(op("timeline.updateClip", { nodeId, clipId: "clip_a", title: "新标题", transitionOut: "dissolve" }), snapshot.workflow, new Map());
  assert.ok(planned);
  const hit = findClip(planned.project, "clip_a")!;
  assert.equal(hit.clip.title, "新标题");
  assert.equal(hit.clip.transitionOut, "dissolve");
  assert.equal(planTimelineWorkspaceOp(op("timeline.updateClip", { nodeId, clipId: "clip_a" }), snapshot.workflow, new Map()), null);
  assert.equal(planTimelineWorkspaceOp(op("timeline.updateClip", { nodeId, clipId: "clip_a", transitionOut: "fade" }), snapshot.workflow, new Map()), null, "非法转场枚举跳过");
});

test("timeline.addCaption 落字幕 clip；空文本跳过", () => {
  const { snapshot, nodeId, captionTrackId } = fixture();
  const planned = planTimelineWorkspaceOp(op("timeline.addCaption", { nodeId, start: 1, duration: 2.5, text: "你好" }), snapshot.workflow, new Map());
  assert.ok(planned);
  const caption = trackOf(planned.project, captionTrackId)!;
  assert.equal(caption.clips.length, 1);
  assert.equal(caption.clips[0].text, "你好");
  assert.equal(caption.clips[0].start, 1);
  assert.equal(clipEnd(caption.clips[0]), 3.5);
  assert.equal(planTimelineWorkspaceOp(op("timeline.addCaption", { nodeId, start: 1, text: "  " }), snapshot.workflow, new Map()), null);
  assert.equal(planTimelineWorkspaceOp(op("timeline.addCaption", { nodeId, text: "好", start: "x" }), snapshot.workflow, new Map()), null, "非有限时间跳过");
});

test("timeline.setTrackFlag 改轨标志；未知轨/空补丁跳过", () => {
  const { snapshot, nodeId, videoTrackId } = fixture();
  const planned = planTimelineWorkspaceOp(op("timeline.setTrackFlag", { nodeId, trackId: videoTrackId, muted: true, name: "主视频" }), snapshot.workflow, new Map());
  assert.ok(planned);
  const track = trackOf(planned.project, videoTrackId)!;
  assert.equal(track.muted, true);
  assert.equal(track.name, "主视频");
  assert.equal(planTimelineWorkspaceOp(op("timeline.setTrackFlag", { nodeId, trackId: "trk_ghost", muted: true }), snapshot.workflow, new Map()), null);
  assert.equal(planTimelineWorkspaceOp(op("timeline.setTrackFlag", { nodeId, trackId: videoTrackId }), snapshot.workflow, new Map()), null);
  assert.equal(planTimelineWorkspaceOp(op("timeline.setTrackFlag", { nodeId, trackId: videoTrackId, muted: "yes" }), snapshot.workflow, new Map()), null, "非布尔跳过");
});

test("未知节点 / 非 smart-clip 节点 / 无时间线 → 干净跳过并计数", () => {
  const { snapshot, nodeId } = fixture();
  const scene = snapshot.workflow.nodes.find((node) => node.kind === "scene")!;
  const planned = buildWorkspaceOpsFromAgent([
    op("timeline.split", { at: 2 }, "node_ghost" as WorkflowNodeId),
    op("timeline.split", { at: 2 }, scene.id),
    op("timeline.split", { at: 2 }, nodeId),
  ], snapshot, null, () => "");
  assert.equal(planned.ops.length, 1, "只有真 smart-clip 节点产出 op");
  assert.equal(planned.skipped, 2);
  assert.ok(planned.touchedNodeIds.has(nodeId));
  assert.ok(!planned.touchedNodeIds.has(scene.id));
});

test("同节点多 op 按序接续：moveClip 后再 split 读的是移动后工程", () => {
  const { snapshot, nodeId } = fixture();
  const planned = buildWorkspaceOpsFromAgent([
    op("timeline.moveClip", { clipId: "clip_b", start: 8 }, nodeId),
    op("timeline.split", { at: 8.5 }, nodeId),
  ], snapshot, null, () => "");
  assert.equal(planned.ops.length, 2);
  assert.equal(planned.skipped, 0);
  const timeline = appliedTimeline(snapshot, planned.ops, nodeId);
  // clip_b 移到 [8,11) 后在 8.5 被切成两段 → 视频轨 3 个 clip（a + b 的两半）
  const video = timeline.tracks[0];
  assert.equal(video.clips.length, 3);
  assert.equal(findClip(timeline, "clip_a")!.clip.start, 0);
  assert.equal(video.clips[1].start, 8);
  assert.equal(video.clips[2].start, 8.5);
  assert.equal(clipEnd(video.clips.at(-1)!), 11);
});

test("locked 轨拒写 → 模型返回原工程 → 计 skipped 不产 op", () => {
  const { snapshot, nodeId, videoTrackId } = fixture();
  const planned = buildWorkspaceOpsFromAgent([
    op("timeline.setTrackFlag", { trackId: videoTrackId, locked: true }, nodeId),
    op("timeline.moveClip", { clipId: "clip_a", start: 9 }, nodeId),
  ], snapshot, null, () => "");
  assert.equal(planned.ops.length, 1, "锁定后的 moveClip 被干净跳过");
  assert.equal(planned.skipped, 1);
  const timeline = appliedTimeline(snapshot, planned.ops, nodeId);
  assert.equal(trackOf(timeline, videoTrackId)!.locked, true);
  assert.equal(findClip(timeline, "clip_a")!.clip.start, 0);
});

test("产出的 update-node 保留既有 content 字段（storyboardKey 不丢）", () => {
  const { snapshot, nodeId } = fixture();
  const planned = planTimelineWorkspaceOp(op("timeline.removeClips", { clipIds: ["clip_b"] }, nodeId), snapshot.workflow, new Map());
  assert.ok(planned);
  const next = applyWorkspaceOps(snapshot, [planned.op]);
  const node = getWorkflowNode(next.workflow, nodeId)!;
  assert.equal(node.content?.kind, "smart-clip");
  assert.equal(node.content.kind === "smart-clip" ? node.content.storyboardKey : undefined, "sb_key_1");
  assert.equal(nodeTimeline(node)!.tracks[0].clips.length, 1);
});
