import assert from "node:assert/strict";
import { test } from "vitest";

import {
  addWorkflowNode,
  createEmptyWorkflow,
  createNodeFromTemplate,
  isCreatableNodeKind,
  isRetiredNodeKind,
  isWorkflowNodeKind,
  RETIRED_NODE_KINDS,
  WORKFLOW_NODE_KINDS,
  workflowNodeTemplates,
} from "./workflow-model";
import { previewFromBackendWorkspaceOps } from "./agent-operation-model";

// K 节点 kind 卫生（dec_06BF21DB6CA48D58A56DE7D3B0）：
// 白名单 = 可创建/可连线/Agent 可提；退役表 = 旧文档只读兜底。

test("模板 kind 无重复键（脚本曾有一条被 Map 覆盖的死条目）", () => {
  const kinds = workflowNodeTemplates.map((template) => template.kind);
  assert.equal(new Set(kinds).size, kinds.length, "workflowNodeTemplates 内 kind 必须唯一");
});

test("白名单与模板一一对应：每个 active kind 有模板，每个模板都是 active kind", () => {
  assert.deepEqual(
    [...workflowNodeTemplates.map((t) => t.kind)].sort(),
    [...WORKFLOW_NODE_KINDS].sort(),
  );
});

test("白名单与退役表互斥", () => {
  for (const kind of RETIRED_NODE_KINDS) {
    assert.equal(isWorkflowNodeKind(kind), false, `${kind} 不得留在 active 白名单`);
    assert.equal(isRetiredNodeKind(kind), true);
  }
  for (const kind of WORKFLOW_NODE_KINDS) {
    assert.equal(isRetiredNodeKind(kind), false, `${kind} 不得被标为退役`);
  }
});

test("Agent 词汇表 = creatable 集：可建 kind 原样通过，非可建/退役声明走启发式降级", () => {
  const preview = previewFromBackendWorkspaceOps(
    [{ previewId: "k", summary: "s", ops: WORKFLOW_NODE_KINDS.map((kind) => ({ kind: "add-node", nodeKind: kind })) }],
    "reply",
  );
  assert.ok(preview);
  for (const [index, kind] of WORKFLOW_NODE_KINDS.entries()) {
    const resolved: string | undefined = preview.operations[index].nodeKind;
    assert.ok(resolved, "add-node op 必须解析出 nodeKind");
    if (isCreatableNodeKind(kind)) {
      assert.equal(resolved, kind, `可建 kind ${kind} 必须被 Agent add-node 词汇表承认`);
    } else {
      assert.equal(isCreatableNodeKind(resolved), true, `${kind} 不可建 → 降级到可建 kind（实得 ${resolved}）`);
    }
  }

  const retired = previewFromBackendWorkspaceOps(
    [{ previewId: "r", summary: "s", ops: [{ kind: "add-node", nodeKind: "frame-analysis", title: "逐帧拉片" }] }],
    "reply",
  );
  assert.ok(retired);
  assert.equal(retired.operations[0].nodeKind, "text", "退役 kind 不承认，启发式兜到 text");
  assert.ok(!isRetiredNodeKind(retired.operations[0].nodeKind));
});

test("退役 kind 不能经 addWorkflowNode / createNodeFromTemplate 新建", () => {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "text", { x: 0, y: 0 }).workflow;
  const attempted = addWorkflowNode(workflow, "shot" as never, { x: 0, y: 0 });
  assert.equal(attempted.nodeId, undefined);
  assert.equal(attempted.workflow.nodes.length, workflow.nodes.length);
  assert.throws(() => createNodeFromTemplate("frame-analysis" as never, { x: 0, y: 0 }));
});

test("createNodeFromTemplate 不再把模板营销字段写进节点状态", () => {
  const node = createNodeFromTemplate("image", { x: 0, y: 0 });
  assert.equal(node.subtitle, "");
  assert.equal(node.detail, "");
  assert.deepEqual(node.tags, []);
  assert.deepEqual(node.metrics, []);
  assert.deepEqual(node.actions, []);
  // 文档种子字段仍正常：标题/摘要/预览按模板播种。
  assert.ok(node.title);
  assert.ok(node.preview.kind);

  const overridden = createNodeFromTemplate("image", { x: 0, y: 0 }, {
    subtitle: "显式副标题",
    detail: "显式详情",
    tags: ["显式"],
    metrics: [{ label: "L", value: "V" }],
  });
  assert.equal(overridden.subtitle, "显式副标题");
  assert.equal(overridden.detail, "显式详情");
  assert.deepEqual(overridden.tags, ["显式"]);
  assert.equal(overridden.metrics[0].value, "V");
});
