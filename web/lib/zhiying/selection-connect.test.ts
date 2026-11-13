import assert from "node:assert/strict";
import { test } from "vitest";

import {
  addWorkflowNode,
  buildEdge,
  createEmptyWorkflow,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "./workflow-model";
import { batchConnectSelection, pickBatchConnectTarget } from "./selection-connect";

function seedNode(
  workflow: WorkflowDocument,
  kind: Parameters<typeof addWorkflowNode>[1],
  box: { x: number; y: number; width: number; height: number },
  id: string,
): WorkflowDocument {
  const result = addWorkflowNode(workflow, kind, { x: box.x, y: box.y }, { nodeId: id as WorkflowNodeId });
  return {
    ...result.workflow,
    nodes: result.workflow.nodes.map((node) => node.id === result.nodeId ? { ...node, box } : node),
  };
}

function fixture() {
  let workflow = createEmptyWorkflow();
  workflow = seedNode(workflow, "text", { x: 0, y: 0, width: 100, height: 80 }, "node_text");
  workflow = seedNode(workflow, "image", { x: 120, y: 0, width: 100, height: 80 }, "node_image");
  workflow = seedNode(workflow, "video", { x: 360, y: 0, width: 140, height: 100 }, "node_video");
  return workflow;
}

function node(workflow: WorkflowDocument, id: string): WorkflowNode {
  return workflow.nodes.find((item) => item.id === id)!;
}

test("pickBatchConnectTarget：取最右侧且能接受全部源的节点", () => {
  const workflow = fixture();
  assert.equal(pickBatchConnectTarget(workflow, ["node_text", "node_image", "node_video"] as WorkflowNodeId[]), "node_video");
  // 没有节点能接受全部源时，不硬塞目标。
  const narrow = seedNode(workflow, "audio", { x: 600, y: 0, width: 100, height: 80 }, "node_audio");
  assert.equal(
    pickBatchConnectTarget(narrow, ["node_text", "node_image", "node_audio"] as WorkflowNodeId[]),
    null,
  );
});

test("batchConnectSelection：合法边全部添加，重复边跳过并计数", () => {
  const workflow = fixture();
  const withDuplicate = {
    ...workflow,
    edges: [buildEdge("node_image" as WorkflowNodeId, "node_video" as WorkflowNodeId, "reference", "参考", "image → video")],
  };
  const result = batchConnectSelection(withDuplicate, ["node_text", "node_image", "node_video"] as WorkflowNodeId[]);
  assert.equal(result.targetId, "node_video");
  assert.equal(result.added, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.workflow.edges.length, 2);
  assert.ok(result.workflow.edges.some((edge) => edge.source.nodeId === "node_text" && edge.target.nodeId === "node_video"));
});

test("batchConnectSelection：超过 maxInputs 的边跳过并计数", () => {
  let workflow = createEmptyWorkflow();
  workflow = seedNode(workflow, "image", { x: 0, y: 0, width: 100, height: 80 }, "node_img_1");
  workflow = seedNode(workflow, "image", { x: 120, y: 0, width: 100, height: 80 }, "node_img_2");
  workflow = seedNode(workflow, "colorgrade", { x: 360, y: 0, width: 100, height: 80 }, "node_grade");
  const result = batchConnectSelection(workflow, ["node_img_1", "node_img_2", "node_grade"] as WorkflowNodeId[]);
  assert.equal(result.targetId, "node_grade");
  assert.equal(result.added, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.workflow.edges.length, 1);
});

test("batchConnectSelection：没有能接受全部源的目标时全部跳过", () => {
  let workflow = createEmptyWorkflow();
  workflow = seedNode(workflow, "audio", { x: 0, y: 0, width: 100, height: 80 }, "node_audio");
  workflow = seedNode(workflow, "image", { x: 120, y: 0, width: 100, height: 80 }, "node_image");
  workflow = seedNode(workflow, "text", { x: 360, y: 0, width: 100, height: 80 }, "node_text");
  const result = batchConnectSelection(workflow, ["node_audio", "node_image", "node_text"] as WorkflowNodeId[]);
  assert.equal(result.targetId, null);
  assert.equal(result.added, 0);
  assert.equal(result.skipped, 3);
  assert.equal(result.workflow.edges.length, 0);
});

test("batchConnectSelection：显式目标下不合法的源边跳过并计数", () => {
  let workflow = createEmptyWorkflow();
  workflow = seedNode(workflow, "image", { x: 0, y: 0, width: 100, height: 80 }, "node_image");
  workflow = seedNode(workflow, "audio", { x: 120, y: 0, width: 100, height: 80 }, "node_audio");
  workflow = seedNode(workflow, "text", { x: 360, y: 0, width: 100, height: 80 }, "node_text");
  const result = batchConnectSelection(
    workflow,
    ["node_image", "node_audio"] as WorkflowNodeId[],
    { targetId: "node_text" as WorkflowNodeId },
  );
  assert.equal(result.added, 1, "text 接受 image");
  assert.equal(result.skipped, 1, "text 不接受 audio");
  assert.equal(result.workflow.edges.length, 1);
});

test("batchConnectSelection：显式目标用于引用组整组连接，目标不在源集合里", () => {
  const workflow = fixture();
  const result = batchConnectSelection(
    workflow,
    ["node_text", "node_image"] as WorkflowNodeId[],
    { targetId: "node_video" as WorkflowNodeId },
  );
  assert.equal(result.targetId, "node_video");
  assert.equal(result.added, 2);
  assert.equal(result.skipped, 0);
  assert.equal(node(result.workflow, "node_video").id, "node_video");
});
