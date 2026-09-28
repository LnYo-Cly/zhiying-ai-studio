/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";
import { workflowShotMedia } from "@/components/canvas/script/film-tab-rows";
import { applyShotNodeBatch, attachShotNodeBatchListener, dispatchShotNodeBatch } from "./canvas-shot-node-batch";

/** 画布：script 节点 + 角色节点 + 图片节点（后两者作镜头引用源）。 */
function seededWorkflow() {
  let workflow = createEmptyWorkflow();
  const content: ScriptNodeContentV2 = {
    kind: "script",
    aspectRatio: "16:9",
    scenes: [{
      id: "sc_1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [],
      shots: [
        { id: "sh_aaaa", number: 1, shotSize: "WS", cameraAngle: "eye", cameraMove: "static", visual: "少女站在天台边缘", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [] },
        { id: "sh_bbbb", number: 2, shotSize: "CU", cameraAngle: "low", cameraMove: "dolly-in", visual: "风掀起衣角", dialogue: "", sfx: "", durationSeconds: 4, characterRefs: [] },
      ],
    }],
  };
  const script = addWorkflowNode(workflow, "script", { x: 500, y: 300 }, { content });
  workflow = script.workflow;
  const character = addWorkflowNode(workflow, "character", { x: 100, y: 100 }, { title: "林晚" });
  workflow = character.workflow;
  const image = addWorkflowNode(workflow, "image", { x: 300, y: 100 }, { title: "天台参考" });
  workflow = image.workflow;
  return {
    workflow,
    scriptNodeId: script.nodeId!,
    characterNodeId: character.nodeId!,
    imageNodeId: image.nodeId!,
  };
}

test("applyShotNodeBatch：逐镜建 video 节点 + result 边（note=shotId）+ 引用 reference 边；幂等跳过已建镜", () => {
  const { workflow, scriptNodeId, characterNodeId, imageNodeId } = seededWorkflow();
  const input = {
    modelId: "seedance-pro",
    ratio: "16:9",
    items: [
      { sceneId: "sc_1", shotId: "sh_aaaa", number: 1, prompt: "镜1 视频 prompt", durationSeconds: 5, refNodeIds: [characterNodeId, imageNodeId] },
      { sceneId: "sc_1", shotId: "sh_bbbb", number: 2, prompt: "镜2 视频 prompt", durationSeconds: 4, refNodeIds: [characterNodeId] },
    ],
  };
  const applied = applyShotNodeBatch(workflow, scriptNodeId, input);
  assert.equal(applied.createdIds.length, 2);

  const videos = applied.workflow.nodes.filter((node) => node.kind === "video");
  assert.equal(videos.length, 2);
  // content 预填真实 composer 语义：prompt/model/settings
  assert.equal(videos[0].content?.kind, "video");
  assert.equal((videos[0].content as { prompt?: string }).prompt, "镜1 视频 prompt");
  assert.equal((videos[0].content as { model?: string }).model, "seedance-pro");
  assert.deepEqual((videos[0].content as { settings?: { ratio?: string; durationSeconds?: number } }).settings, { ratio: "16:9", durationSeconds: 5 });
  // status 缺省（不启动生成，未假装 generating）
  assert.notEqual(videos[0].status, "generating");

  // script→video result 边 note=shotId：workflowShotMedia 回查命中
  const media = workflowShotMedia(applied.workflow, scriptNodeId);
  assert.equal(media("sh_aaaa").find((m) => m.kind === "video")?.nodeId, videos[0].id);
  assert.equal(media("sh_bbbb").find((m) => m.kind === "video")?.nodeId, videos[1].id);

  // 引用节点 → reference 边（角色+构图入镜1，角色入镜2）
  const refs0 = applied.workflow.edges.filter((e) => e.kind === "reference" && e.target.nodeId === videos[0].id);
  assert.deepEqual(refs0.map((e) => e.source.nodeId).sort(), [characterNodeId, imageNodeId].sort());
  const refs1 = applied.workflow.edges.filter((e) => e.kind === "reference" && e.target.nodeId === videos[1].id);
  assert.deepEqual(refs1.map((e) => e.source.nodeId), [characterNodeId]);

  // 幂等：重放同一批 items，零新增零重边
  const replayed = applyShotNodeBatch(applied.workflow, scriptNodeId, input);
  assert.equal(replayed.createdIds.length, 0);
  assert.equal(replayed.workflow.nodes.length, applied.workflow.nodes.length);
  assert.equal(replayed.workflow.edges.length, applied.workflow.edges.length);
});

test("dispatch→listener 往返：函数式更新落图，done 回执 created/nodeIds 一致", async () => {
  const { workflow, scriptNodeId, characterNodeId } = seededWorkflow();
  const store = { workflow };
  const setWorkflow = (updater: unknown) => {
    store.workflow = typeof updater === "function"
      ? (updater as (current: WorkflowDocument) => WorkflowDocument)(store.workflow)
      : updater as WorkflowDocument;
  };
  const banners: string[] = [];
  const detach = attachShotNodeBatchListener({ workflow: store.workflow, setWorkflow, setBanner: (m) => banners.push(m) });
  try {
    const result = await dispatchShotNodeBatch(scriptNodeId, {
      modelId: "seedance-pro",
      ratio: "9:16",
      items: [{ sceneId: "sc_1", shotId: "sh_aaaa", number: 1, prompt: "P", durationSeconds: 5, refNodeIds: [characterNodeId] }],
    });
    assert.equal(result.created, 1);
    assert.equal(result.nodeIds.length, 1);
    assert.ok(store.workflow.nodes.some((n) => n.id === result.nodeIds[0] && n.kind === "video"));
    assert.equal(store.workflow.edges.filter((e) => e.kind === "result" && e.note === "sh_aaaa").length, 1);
    assert.ok(banners[0]?.includes("1 个视频节点"));
  } finally {
    detach();
  }
});

test("script 节点不存在/空 items：done(0) 且不改图", async () => {
  const { workflow, scriptNodeId } = seededWorkflow();
  assert.deepEqual(applyShotNodeBatch(workflow, "node_missing" as WorkflowNodeId, { items: [{ sceneId: "sc_1", shotId: "sh_aaaa" }] }).createdIds, []);
  assert.deepEqual(applyShotNodeBatch(workflow, scriptNodeId, { items: [] }).createdIds, []);
});
