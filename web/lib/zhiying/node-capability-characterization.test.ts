/**
 * H 任务特征测试：迁移前先钉死「现有行为基线」。
 * - 合法连接矩阵：迁移前 connectWorkflowNodes 对全部白名单 kind 对放行（无类型约束）。
 *   注册表落地后本断言替换为派生矩阵快照——diff 即本任务的行为变更清单。
 * - composer 归属 / 可建集合 / agent 可建集合 / 端口显示：注册表派生后必须不变
 *   的能力面保持不变；矩阵与端口为注册表带来的有意变更。
 */
import assert from "node:assert/strict";
import { test } from "vitest";

import {
  addWorkflowNode,
  connectWorkflowNodes,
  createEmptyWorkflow,
  WORKFLOW_NODE_KINDS,
  type WorkflowDocument,
  type WorkflowNodeKind,
} from "@/lib/zhiying/workflow-model";
import { isLocalComposerNode } from "@/components/canvas/node-local-composer-types";
import { isTaskComposerNode } from "@/components/canvas/node-task-composer-types";
import { CANVAS_CREATABLE_NODE_KINDS } from "@/components/create/canvas/canvas-types";
import { nodeHasPort } from "@/components/create/canvas/canvas-utils";
import { agentNodeKinds } from "@/lib/zhiying/agent-operation-model";

function makeNodePair(workflow: WorkflowDocument, sourceKind: WorkflowNodeKind, targetKind: WorkflowNodeKind) {
  const source = addWorkflowNode(workflow, sourceKind, { x: 0, y: 0 });
  const target = addWorkflowNode(source.workflow, targetKind, { x: 400, y: 0 });
  return { workflow: target.workflow, sourceId: source.nodeId!, targetId: target.nodeId! };
}

test("特征·连接矩阵改由注册表裁决：语义合法对可连，越界对被拒", () => {
  // 迁移前矩阵为全连通；迁移后按 produces/accepts 收窄。完整快照见
  // node-capability-registry.test.ts，此处钉住代表性的变更对。
  const legal: [WorkflowNodeKind, WorkflowNodeKind][] = [
    ["text", "image"], ["image", "video"], ["character", "script"], ["scene", "director"],
    ["director", "video"], ["smart-clip", "video"], ["script", "smart-clip"],
    // 现存业务流钉住：设定图→锚点 reference（canvas-quick-asset）、截图→image result（capture-promote）
    ["image", "character"], ["image", "scene"], ["director", "image"],
  ];
  for (const [sourceKind, targetKind] of legal) {
    const { workflow, sourceId, targetId } = makeNodePair(createEmptyWorkflow(), sourceKind, targetKind);
    assert.ok(connectWorkflowNodes(workflow, sourceId, targetId).edgeId, `${sourceKind} → ${targetKind} 应保持可连`);
  }
  const nowIllegal: [WorkflowNodeKind, WorkflowNodeKind][] = [
    ["video", "scene"], ["video", "character"], ["video", "script"], ["audio", "image"], ["smart-clip", "smart-clip"],
  ];
  for (const [sourceKind, targetKind] of nowIllegal) {
    const { workflow, sourceId, targetId } = makeNodePair(createEmptyWorkflow(), sourceKind, targetKind);
    assert.equal(connectWorkflowNodes(workflow, sourceId, targetId).edgeId, undefined, `${sourceKind} → ${targetKind} 注册表下应被拒`);
  }
});

test("特征·composer 归属集合不变", () => {
  const probe = (kind: WorkflowNodeKind) => {
    const { workflow, sourceId } = makeNodePair(createEmptyWorkflow(), kind, "text");
    return workflow.nodes.find((node) => node.id === sourceId)!;
  };
  assert.deepEqual(
    WORKFLOW_NODE_KINDS.filter((kind) => isLocalComposerNode(probe(kind))).sort(),
    ["audio", "image", "text", "video"],
  );
  assert.deepEqual(
    WORKFLOW_NODE_KINDS.filter((kind) => isTaskComposerNode(probe(kind))).sort(),
    ["director", "smart-clip"],
  );
});

test("特征·可建集合与 agent 可建集合", () => {
  // canvas-shared-foundation：13 个新 kind creatable（skill 与 art-critique 除外——
  // skill 由技能库插入；art-critique 待视觉分析服务接入后再放开，见独立评审 B1）；
  // script 按已批准设计恢复创建入口（影策新建菜单一等入口）。
  assert.deepEqual(
    [...CANVAS_CREATABLE_NODE_KINDS].sort(),
    [
      "audio", "director", "image", "script", "smart-clip", "text", "video",
      "batch-table", "chart", "colorgrade", "compare", "config", "drawing",
      "frame", "html", "markdown", "media-conversion", "panorama", "svg",
    ].sort(),
  );
  // 迁移后：agent add-node 词汇表 = 注册表 creatable 集合（能说的就能建）。
  assert.deepEqual([...agentNodeKinds()].sort(), [...CANVAS_CREATABLE_NODE_KINDS].sort());
});

test("特征·端口显示：产出+接受面双端口；只消费无输出口；frame 容器无端口", () => {
  const dualPortKinds: WorkflowNodeKind[] = [
    "character", "scene", "director", "image", "video", "script", "text", "audio", "smart-clip",
    "drawing", "markdown", "svg", "html", "colorgrade", "media-conversion", "skill",
  ];
  const inputOnlyKinds: WorkflowNodeKind[] = [
    "panorama", "compare", "chart", "batch-table", "config", "art-critique",
  ];
  for (const kind of dualPortKinds) {
    assert.equal(nodeHasPort(kind, "input"), true, `${kind} 输入端口`);
    assert.equal(nodeHasPort(kind, "output"), true, `${kind} 输出端口`);
  }
  for (const kind of inputOnlyKinds) {
    assert.equal(nodeHasPort(kind, "input"), true, `${kind} 输入端口`);
    assert.equal(nodeHasPort(kind, "output"), false, `${kind} 无输出端口`);
  }
  assert.equal(nodeHasPort("frame", "input"), false);
  assert.equal(nodeHasPort("frame", "output"), false);
});
