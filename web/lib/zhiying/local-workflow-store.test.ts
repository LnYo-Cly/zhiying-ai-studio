import assert from "node:assert/strict";
import { test } from "vitest";

import { createSeedWorkflow, loadWorkflow, parseWorkflow, saveWorkflow, WORKFLOW_STORAGE_KEY, type WorkflowStorage } from "./workflow-model";

test("workflow storage rejects invalid or foreign drafts and reports write errors", () => {
  const workflow = createSeedWorkflow("storage check");
  const values = new Map<string, string>();
  const storage: WorkflowStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };

  saveWorkflow(storage, workflow, new Date("2026-07-13T00:00:00.000Z"));
  const restored = loadWorkflow(storage, workflow.projectId);
  assert.equal(restored?.projectId, workflow.projectId);
  assert.equal(restored?.updatedAt, "2026-07-13T00:00:00.000Z");
  assert.equal(restored?.nodes.length, workflow.nodes.length);
  assert.equal(restored?.edges.length, workflow.edges.length);
  assert.deepEqual(restored?.nodes[1].box, workflow.nodes[1].box);
  assert.equal(loadWorkflow(storage, "workflow_foreign"), null);
  assert.equal(parseWorkflow("{bad-json"), null);
  assert.equal(parseWorkflow(JSON.stringify({ ...workflow, schemaVersion: 2 })), null);
  // 退役/未知 kind 不再整篇拒绝：滤掉无效节点及其连线后照常加载（不 crash）。
  const onlyInvalid = parseWorkflow(JSON.stringify({ ...workflow, nodes: [{ ...workflow.nodes[0], kind: "unknown" }] }));
  assert.equal(onlyInvalid?.nodes.length, 0);
  const mixed = parseWorkflow(JSON.stringify({ ...workflow, nodes: [...workflow.nodes, { ...workflow.nodes[0], id: "node_retired", kind: "comfyui" }] }));
  assert.equal(mixed?.nodes.length, workflow.nodes.length);
  assert.throws(() => saveWorkflow({ ...storage, setItem: () => { throw new Error("quota"); } }, workflow), /quota/);
  // 协作 P0：key 带用户作用域（测试环境无登录态 → u:anon），隔离同浏览器换账号的画布副本
  assert.ok(values.get(`${WORKFLOW_STORAGE_KEY}:u:anon:${workflow.projectId}`));

  const foreignWorkflow = createSeedWorkflow("foreign project");
  saveWorkflow(storage, foreignWorkflow);
  assert.equal(loadWorkflow(storage, workflow.projectId)?.projectId, workflow.projectId);
  assert.equal(loadWorkflow(storage, foreignWorkflow.projectId)?.projectId, foreignWorkflow.projectId);
});


