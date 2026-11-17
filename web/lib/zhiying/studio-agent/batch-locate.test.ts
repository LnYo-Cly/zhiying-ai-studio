// 批看板「在画布定位」的解析规则：批项 → 结果资产所属节点；工具输出 → 显式节点 ID。

import { describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { extractLocatableNodeId, findNodeIdByAssetIds } from "./batch-locate";

function workflowWithMedia(assetIds: string[]) {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  return {
    id: created.nodeId!,
    nodes: created.workflow.nodes.map((node) => ({
      ...node,
      content: { kind: "image" as const, assetIds },
    })),
  };
}

describe("findNodeIdByAssetIds", () => {
  test("命中结果资产所属节点，多个节点时取首个交集", () => {
    const first = workflowWithMedia(["ast_1", "ast_2"]);
    const second = workflowWithMedia(["ast_3"]);
    const nodes = [...first.nodes, ...second.nodes];

    expect(findNodeIdByAssetIds(nodes, ["ast_3"])).toBe(second.id);
    expect(findNodeIdByAssetIds(nodes, ["ast_9", "ast_2"])).toBe(first.id);
  });

  test("无交集、空资产列表或无 assetIds 的节点都返回 null", () => {
    const media = workflowWithMedia(["ast_1"]);
    const script = addWorkflowNode(createEmptyWorkflow(), "script", { x: 0, y: 0 });

    expect(findNodeIdByAssetIds(media.nodes, ["ast_missing"])).toBeNull();
    expect(findNodeIdByAssetIds(media.nodes, [])).toBeNull();
    expect(findNodeIdByAssetIds(script.workflow.nodes, ["ast_1"])).toBeNull();
  });
});

describe("extractLocatableNodeId", () => {
  test("按 nodeId / targetNodeId / createdNodeIds / updatedNodeIds / nodeIds 顺序提取", () => {
    expect(extractLocatableNodeId({ nodeId: "node_1" })).toBe("node_1");
    expect(extractLocatableNodeId({ targetNodeId: "node_2" })).toBe("node_2");
    expect(extractLocatableNodeId({ createdNodeIds: ["node_3"] })).toBe("node_3");
    expect(extractLocatableNodeId({ updatedNodeIds: ["node_4"] })).toBe("node_4");
    expect(extractLocatableNodeId({ nodeIds: ["node_5", "node_6"] })).toBe("node_5");
  });

  test("给了当前画布节点集合时只接受画布上存在的节点", () => {
    const existing = new Set(["node_9"]);

    expect(extractLocatableNodeId({ createdNodeIds: ["node_gone", "node_9"] }, existing)).toBe("node_9");
    expect(extractLocatableNodeId({ nodeId: "node_gone" }, existing)).toBeNull();
  });

  test("缺失、空串、非字符串或非数组输出都返回 null", () => {
    expect(extractLocatableNodeId(null)).toBeNull();
    expect(extractLocatableNodeId(undefined)).toBeNull();
    expect(extractLocatableNodeId({})).toBeNull();
    expect(extractLocatableNodeId({ nodeId: "  " })).toBeNull();
    expect(extractLocatableNodeId({ nodeId: 42 })).toBeNull();
    expect(extractLocatableNodeId({ nodeIds: "node_1" })).toBeNull();
  });
});
