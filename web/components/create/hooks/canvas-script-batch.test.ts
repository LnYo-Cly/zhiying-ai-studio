/** @vitest-environment jsdom */

/** 卡上批量生图：无首帧镜头进工作区批量队列；全已有则只提示不入队。 */

import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { SceneSection } from "@/lib/zhiying/workflow-types";
import {
  attachScriptBatchListener,
  dispatchScriptBatch,
  SCRIPT_BATCH_EVENT,
} from "./canvas-script-batch";

function workflowWithShots(firstFrames: (string | undefined)[]): { workflow: WorkflowDocument; scriptId: WorkflowNodeId } {
  let workflow = createEmptyWorkflow();
  workflow = addWorkflowNode(workflow, "script", { x: 0, y: 0 }).workflow;
  const script = workflow.nodes.find((n) => n.kind === "script")!;
  const scenes: SceneSection[] = [{
    id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [],
    shots: firstFrames.map((firstFrameNodeId, i) => ({
      id: `sh_${i + 1}`, number: i + 1, shotSize: "MS" as const, cameraAngle: "eye" as const,
      cameraMove: "static" as const, visual: `画面${i + 1}`, dialogue: "", sfx: "",
      durationSeconds: 5, characterRefs: [], ...(firstFrameNodeId ? { firstFrameNodeId } : {}),
    })),
  }];
  workflow = {
    ...workflow,
    nodes: workflow.nodes.map((n) => (n.id === script.id ? { ...n, content: { kind: "script", scenes } } : n)),
  } as WorkflowDocument;
  return { workflow, scriptId: script.id };
}

test("无首帧镜头进队列，已有首帧跳过", () => {
  const { workflow, scriptId } = workflowWithShots(["node_img", undefined]);
  const enqueue = vi.fn();
  const setBanner = vi.fn();
  const detach = attachScriptBatchListener({
    workflow, shotQueue: { enqueue } as never, setBanner: setBanner as never,
  });
  try {
    dispatchScriptBatch(scriptId, "image");
    assert.equal(enqueue.mock.calls.length, 1);
    const tasks = enqueue.mock.calls[0]![0];
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].shotId, "sh_2");
    assert.equal(tasks[0].kind, "image");
    assert.match(String(setBanner.mock.calls[0]?.[0] ?? ""), /已将 1 个镜头加入批量队列/);
  } finally {
    detach();
  }
});

test("全已有首帧时只提示不入队", () => {
  const { workflow, scriptId } = workflowWithShots(["node_img"]);
  const enqueue = vi.fn();
  const setBanner = vi.fn();
  const detach = attachScriptBatchListener({
    workflow, shotQueue: { enqueue } as never, setBanner: setBanner as never,
  });
  try {
    dispatchScriptBatch(scriptId, "image");
    assert.equal(enqueue.mock.calls.length, 0);
    assert.match(String(setBanner.mock.calls[0]?.[0] ?? ""), /没有待生成的镜头/);
  } finally {
    detach();
  }
});

test("video：有首帧镜头进视频队列，无首帧跳过", () => {
  const { workflow, scriptId } = workflowWithShots(["node_img", undefined]);
  const enqueue = vi.fn();
  const setBanner = vi.fn();
  const detach = attachScriptBatchListener({
    workflow, shotQueue: { enqueue } as never, setBanner: setBanner as never,
  });
  try {
    dispatchScriptBatch(scriptId, "video");
    assert.equal(enqueue.mock.calls.length, 1);
    const tasks = enqueue.mock.calls[0]![0];
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].shotId, "sh_1");
    assert.equal(tasks[0].kind, "video");
  } finally {
    detach();
  }
});

test("video：全无首帧时提示先出首帧", () => {
  const { workflow, scriptId } = workflowWithShots([undefined]);
  const enqueue = vi.fn();
  const setBanner = vi.fn();
  const detach = attachScriptBatchListener({
    workflow, shotQueue: { enqueue } as never, setBanner: setBanner as never,
  });
  try {
    dispatchScriptBatch(scriptId, "video");
    assert.equal(enqueue.mock.calls.length, 0);
    assert.match(String(setBanner.mock.calls[0]?.[0] ?? ""), /先出首帧/);
  } finally {
    detach();
  }
});

test("非法 detail 不处理", () => {
  const { workflow } = workflowWithShots([undefined]);
  const enqueue = vi.fn();
  const detach = attachScriptBatchListener({ workflow, shotQueue: { enqueue } as never, setBanner: (() => {}) as never });
  try {
    window.dispatchEvent(new CustomEvent(SCRIPT_BATCH_EVENT, { detail: null }));
    window.dispatchEvent(new CustomEvent(SCRIPT_BATCH_EVENT, { detail: { nodeId: "x" } }));
    window.dispatchEvent(new CustomEvent(SCRIPT_BATCH_EVENT, { detail: { nodeId: "x", kind: "video" } }));
    assert.equal(enqueue.mock.calls.length, 0);
  } finally {
    detach();
  }
});
