import assert from "node:assert/strict";
import { test } from "vitest";

import { resolveAgentNodeTarget } from "./agent-target-resolution";
import { addWorkflowNode, createSeedWorkflow, type WorkflowDocument } from "./workflow-model";
import type { WorkflowNodeId } from "./workflow-model";

function docWith(...titles: string[]): { workflow: WorkflowDocument; ids: WorkflowNodeId[] } {
  let workflow = createSeedWorkflow("resolution test");
  const ids: WorkflowNodeId[] = [];
  for (const title of titles) {
    const inserted = addWorkflowNode(workflow, "text", { x: 0, y: ids.length * 400 }, { title });
    workflow = inserted.workflow;
    if (inserted.nodeId) ids.push(inserted.nodeId);
  }
  return { workflow, ids };
}

test("id 级：ref 命中库内节点 id → via=id", () => {
  const { workflow, ids } = docWith("视频甲");
  const resolution = resolveAgentNodeTarget(workflow, { ref: ids[0] });
  assert.equal(resolution.nodeId, ids[0]);
  assert.equal(resolution.via, "id");
  assert.match(resolution.receipt, /id 命中/);
});

test("名称级：ref 塞的是标题（模型常把名字写进 id 字段）→ via=name", () => {
  const { workflow, ids } = docWith("开场分镜");
  const resolution = resolveAgentNodeTarget(workflow, { ref: "开场分镜" });
  assert.equal(resolution.nodeId, ids[0]);
  assert.equal(resolution.via, "name");
});

test("名称级：显式 name 字段优先且支持子串（唯一命中）", () => {
  const { workflow, ids } = docWith("主角设定卡", "主角设定卡·草稿");
  const resolution = resolveAgentNodeTarget(workflow, { name: "设定卡·草稿" });
  assert.equal(resolution.nodeId, ids[1]);
  assert.equal(resolution.via, "name");
});

test("名称级：子串命中多个 → 失败并列出候选，不静默挑一个", () => {
  const { workflow } = docWith("分镜一", "分镜二");
  const resolution = resolveAgentNodeTarget(workflow, { ref: "分镜" });
  assert.equal(resolution.nodeId, null);
  assert.equal(resolution.via, null);
  assert.match(resolution.receipt, /匹配到 2 个节点/);
});

test("上下文级：无命中时回落当前选中；allowContext=false（删类）不兜底", () => {
  const { workflow, ids } = docWith("任意节点");
  const allowed = resolveAgentNodeTarget(workflow, { ref: "不存在" }, { selectedNodeId: ids[0] }, { allowContext: true });
  assert.equal(allowed.nodeId, ids[0]);
  assert.equal(allowed.via, "context");
  assert.match(allowed.receipt, /回落到当前选中/);

  const refused = resolveAgentNodeTarget(workflow, { ref: "不存在" }, { selectedNodeId: ids[0] });
  assert.equal(refused.nodeId, null);
  assert.match(refused.receipt, /找不到目标节点「不存在」/);
});

test("上下文级：无选中时回落最近新增（链式操作终点）", () => {
  const { workflow, ids } = docWith("刚生成的节点");
  const resolution = resolveAgentNodeTarget(workflow, {}, { lastInsertedId: ids[0] }, { allowContext: true });
  assert.equal(resolution.nodeId, ids[0]);
  assert.equal(resolution.via, "context");
  assert.match(resolution.receipt, /最近新增/);
});

test("彻底失败：无 hint 且无上下文 → 可读回执而非异常", () => {
  const { workflow } = docWith("甲");
  const resolution = resolveAgentNodeTarget(workflow, {}, {}, { allowContext: true });
  assert.equal(resolution.nodeId, null);
  assert.equal(resolution.via, null);
  assert.equal(resolution.receipt, "未提供可消解的目标节点");
});
