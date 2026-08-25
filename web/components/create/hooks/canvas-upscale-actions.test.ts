/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test, vi } from "vitest";

import type { ComposerDraft } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import type { ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";
import { attachUpscaleCandidateListener, HD_UPSCALE_PROMPT } from "./canvas-upscale-actions";

const quoteMock = vi.hoisted(() => vi.fn(async (_draft: ComposerDraft) => ({ quoteId: "q_hd" })));
vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  listComposerModels: vi.fn(async () => [{ id: "m_img", enabled: true }]),
  quoteComposer: quoteMock,
  submitComposer: vi.fn(async () => ({ submissionId: "sub_hd", status: "queued" })),
}));

/** script 节点（9:16）+ 候选 image 节点（result 边 note=shotId）的最小画布。 */
function workflowWithCandidate(): { workflow: WorkflowDocument; scriptNodeId: string; candidateId: string } {
  const content: ScriptNodeContentV2 = {
    kind: "script", aspectRatio: "9:16",
    scenes: [{ id: "sc_1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [], shots: [
      { id: "sh_aaaa", number: 1, shotSize: "WS", cameraAngle: "eye", cameraMove: "static", visual: "少女站在天台边缘", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [] },
    ] }],
  };
  const seeded = addWorkflowNode(createEmptyWorkflow(), "script", { x: 500, y: 300 }, { content });
  assert.ok(seeded.nodeId);
  const candidate = addWorkflowNode(seeded.workflow, "image", { x: 320, y: 700 }, {
    title: "镜头 #1",
    content: { kind: "image", url: "https://storage/c.png", assetIds: ["asset_x"] },
  });
  assert.ok(candidate.nodeId);
  const wired = connectWorkflowNodes(candidate.workflow, seeded.nodeId, candidate.nodeId, "result");
  assert.ok(wired.edgeId);
  const withNote = { ...wired.workflow, edges: wired.workflow.edges.map((e) => e.id === wired.edgeId ? { ...e, note: "sh_aaaa" } : e) };
  return { workflow: withNote, scriptNodeId: seeded.nodeId!, candidateId: candidate.nodeId! };
}

function mount(workflow: WorkflowDocument) {
  const store = { workflow };
  const setWorkflow = (updater: unknown) => {
    store.workflow = typeof updater === "function"
      ? (updater as (current: WorkflowDocument) => WorkflowDocument)(store.workflow)
      : updater as WorkflowDocument;
  };
  const banners: string[] = [];
  const submissions: string[] = [];
  const detach = attachUpscaleCandidateListener({
    workflow,
    setWorkflow,
    setBanner: (message) => { banners.push(message); },
    applyComposerSubmission: (nodeId) => { submissions.push(nodeId); },
  });
  return { store, banners, submissions, detach };
}

test("script 链候选精修：draft 2k/同文案/源资产，新节点挂 result 边 note=shotId", async () => {
  const { workflow, scriptNodeId, candidateId } = workflowWithCandidate();
  const { store, banners, submissions, detach } = mount(workflow);
  try {
    window.dispatchEvent(new CustomEvent("zhiying:canvas-upscale-candidate", { detail: { sourceNodeId: candidateId } }));
    await vi.waitFor(() => assert.equal(quoteMock.mock.calls.length, 1));
  } finally {
    detach();
  }

  // draft 形态：hd preset 文案 + 2k + count 1 + 源资产 + 画幅继承 script
  const draft = quoteMock.mock.calls[0][0];
  const image = draft.parameters.image as { resolution?: string; count?: number; sourceAssetIds?: string[]; ratio?: string };
  assert.equal(draft.prompt, HD_UPSCALE_PROMPT);
  assert.equal(draft.prompt, "提升这张图的分辨率与细节清晰度，保持构图、人物与风格完全不变");
  assert.equal(image.resolution, "2k");
  assert.equal(image.count, 1);
  assert.deepEqual(image.sourceAssetIds, ["asset_x"]);
  assert.equal(image.ratio, "9:16");

  // 新节点：标题带「精修」、generating、提交写回它
  const hdNode = store.workflow.nodes.find((n) => n.title.endsWith("· 精修"));
  assert.ok(hdNode, "应 spawn 精修结果节点");
  assert.equal(hdNode.status, "generating");
  assert.deepEqual(submissions, [hdNode.id]);
  // result 边 script→新节点 note=shotId（scriptShotMedia 据此回查候选）
  const edge = store.workflow.edges.find((e) => e.kind === "result" && e.target.nodeId === hdNode.id);
  assert.ok(edge, "应有 result 边挂回");
  assert.equal(edge.source.nodeId, scriptNodeId);
  assert.equal(edge.note, "sh_aaaa");
  assert.ok(banners.some((b) => b.includes("精修高清已提交")));
});

test("无 script 链候选精修：新节点落源节点旁 + reference 边（独立画布编辑结果模式）", async () => {
  const seeded = addWorkflowNode(createEmptyWorkflow(), "image", { x: 400, y: 400 }, {
    title: "参考图",
    content: { kind: "image", url: "https://storage/r.png", assetIds: ["asset_r"] },
  });
  assert.ok(seeded.nodeId);
  const { store, detach } = mount(seeded.workflow);
  try {
    window.dispatchEvent(new CustomEvent("zhiying:canvas-upscale-candidate", { detail: { sourceNodeId: seeded.nodeId! } }));
    await vi.waitFor(() => assert.equal(quoteMock.mock.calls.length, 1));
  } finally {
    detach();
  }
  quoteMock.mockClear();

  const hdNode = store.workflow.nodes.find((n) => n.title.endsWith("· 精修"));
  assert.ok(hdNode);
  const edge = store.workflow.edges.find((e) => e.target.nodeId === hdNode.id);
  assert.ok(edge);
  assert.equal(edge.kind, "reference");
  assert.equal(edge.source.nodeId, seeded.nodeId);
});

test("非 image 候选（kind 守卫）：不提交只提示", async () => {
  const seeded = addWorkflowNode(createEmptyWorkflow(), "video", { x: 400, y: 400 }, {
    title: "镜头 #1 视频",
    content: { kind: "video", videoUrl: "https://storage/v.mp4", assetIds: ["asset_v"] },
  });
  assert.ok(seeded.nodeId);
  const { banners, detach } = mount(seeded.workflow);
  try {
    window.dispatchEvent(new CustomEvent("zhiying:canvas-upscale-candidate", { detail: { sourceNodeId: seeded.nodeId! } }));
    await vi.waitFor(() => assert.ok(banners.length > 0));
  } finally {
    detach();
  }
  assert.equal(quoteMock.mock.calls.length, 0);
});
