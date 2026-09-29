/**
 * H 任务特征测试：迁移前先钉死「现有行为基线」。
 * - 合法连接矩阵：迁移前 connectWorkflowNodes 对全部白名单 kind 对放行（无类型约束）。
 *   注册表落地后本断言替换为派生矩阵快照——diff 即本任务的行为变更清单。
 * - composer 归属 / 可建集合 / agent 可建集合 / 端口显示：注册表派生后必须不变。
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

test("特征·迁移前连接矩阵：白名单 kind 任意两两可连（无类型约束）", () => {
  for (const sourceKind of WORKFLOW_NODE_KINDS) {
    for (const targetKind of WORKFLOW_NODE_KINDS) {
      if (sourceKind === targetKind) continue;
      const { workflow, sourceId, targetId } = makeNodePair(createEmptyWorkflow(), sourceKind, targetKind);
      const result = connectWorkflowNodes(workflow, sourceId, targetId);
      assert.ok(result.edgeId, `${sourceKind} → ${targetKind} 迁移前应可连`);
    }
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
  assert.deepEqual(
    [...CANVAS_CREATABLE_NODE_KINDS],
    ["text", "image", "video", "audio", "director", "smart-clip"],
  );
  // 迁移前：agent add-node 词汇表 = 全部白名单 kind（后端声明的 kind 原样信任）。
  // 迁移后断言改为「agent 可建 = 注册表 creatable 集合」。
  assert.deepEqual([...agentNodeKinds()].sort(), [...WORKFLOW_NODE_KINDS].sort());
});

test("特征·端口显示：迁移前白名单 kind 双侧端口恒在", () => {
  for (const kind of WORKFLOW_NODE_KINDS) {
    assert.equal(nodeHasPort(kind, "input"), true, `${kind} 迁移前有输入端口`);
    assert.equal(nodeHasPort(kind, "output"), true, `${kind} 迁移前有输出端口`);
  }
});
