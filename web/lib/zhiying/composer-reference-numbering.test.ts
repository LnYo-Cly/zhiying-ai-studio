import { describe, expect, test } from "vitest";

import { getConnectionBlockReason } from "./node-capability-registry";
import {
  addWorkflowNode,
  connectWorkflowNodes,
  createEmptyWorkflow,
  removeWorkflowEdge,
  type WorkflowDocument,
  type WorkflowNodeId,
} from "./workflow-model";

function spawn(workflow: WorkflowDocument, kind: "text" | "image" | "video" | "audio") {
  const result = addWorkflowNode(workflow, kind, { x: 0, y: 0 });
  return { workflow: result.workflow, nodeId: result.nodeId as WorkflowNodeId };
}

function connect(workflow: WorkflowDocument, source: WorkflowNodeId, target: WorkflowNodeId) {
  const result = connectWorkflowNodes(workflow, source, target, "reference");
  const edge = result.workflow.edges.find((item) => item.id === result.edgeId);
  return { workflow: result.workflow, edge };
}

describe("I 引用语法：按资源类型的稳定序号", () => {
  test("同类型各自从 1 递增，跨类型独立计数", () => {
    let workflow = createEmptyWorkflow();
    const image1 = spawn(workflow, "image"); workflow = image1.workflow;
    const image2 = spawn(workflow, "image"); workflow = image2.workflow;
    const text = spawn(workflow, "text"); workflow = text.workflow;
    const video = spawn(workflow, "video"); workflow = video.workflow;

    const e1 = connect(workflow, image1.nodeId, video.nodeId);
    const e2 = connect(e1.workflow, image2.nodeId, video.nodeId);
    const e3 = connect(e2.workflow, text.nodeId, video.nodeId);

    expect(e1.edge?.referenceOrdinal).toBe(1); // 图片1
    expect(e2.edge?.referenceOrdinal).toBe(2); // 图片2
    expect(e3.edge?.referenceOrdinal).toBe(1); // 文本1（独立计数，不是 3）
  });

  test("删除入边后其余编号不重排，新入边取该类型最大号 +1", () => {
    let workflow = createEmptyWorkflow();
    const image1 = spawn(workflow, "image"); workflow = image1.workflow;
    const image2 = spawn(workflow, "image"); workflow = image2.workflow;
    const image3 = spawn(workflow, "image"); workflow = image3.workflow;
    const video = spawn(workflow, "video"); workflow = video.workflow;

    const e1 = connect(workflow, image1.nodeId, video.nodeId);
    const e2 = connect(e1.workflow, image2.nodeId, video.nodeId);

    // 删除 图片1 → 图片2 仍为 2
    const removed = removeWorkflowEdge(e2.workflow, e1.edge!.id);
    const survivor = removed.edges.find((edge) => edge.id === e2.edge!.id);
    expect(survivor?.referenceOrdinal).toBe(2);

    // 新图片入边 → 图片3（不复用已删的 1）
    const e3 = connect(removed, image3.nodeId, video.nodeId);
    expect(e3.edge?.referenceOrdinal).toBe(3);
  });

  test("maxInputs 满时拒绝并给出原因", () => {
    let workflow = createEmptyWorkflow();
    const audio = spawn(workflow, "audio"); workflow = audio.workflow;
    const sources: WorkflowNodeId[] = [];
    for (let i = 0; i < 5; i += 1) {
      const text = spawn(workflow, "text");
      workflow = text.workflow;
      sources.push(text.nodeId);
    }
    // audio maxInputs = 4（注册表真源），第 5 条应被拒绝
    for (const source of sources.slice(0, 4)) {
      const { workflow: next, edge } = connect(workflow, source, audio.nodeId);
      expect(edge).toBeDefined();
      workflow = next;
    }
    const rejected = connectWorkflowNodes(workflow, sources[4], audio.nodeId, "reference");
    expect(rejected.edgeId).toBeUndefined();
    expect(rejected.workflow.edges.length).toBe(4);
    expect(getConnectionBlockReason(workflow, sources[4], audio.nodeId)).toBe("目标节点输入已满。");
  });

  test("重复连线不增发序号", () => {
    let workflow = createEmptyWorkflow();
    const image = spawn(workflow, "image"); workflow = image.workflow;
    const video = spawn(workflow, "video"); workflow = video.workflow;

    const first = connect(workflow, image.nodeId, video.nodeId);
    const dup = connect(first.workflow, image.nodeId, video.nodeId);
    expect(dup.edge?.id).toBe(first.edge?.id);
    expect(dup.workflow.edges.length).toBe(1);
  });
});
