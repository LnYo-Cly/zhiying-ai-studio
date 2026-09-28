import assert from "node:assert/strict";
import { test } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, getWorkflowNode, parseWorkflow, serializeWorkflow } from "./workflow-model";
import { createDirectorScene } from "./director/director-scene";
import type { WorkflowDocument } from "./workflow-types";

function workflowWithDirectorScene(scene = createDirectorScene("测试场景"), shotId = scene.activeShotId): WorkflowDocument {
  const added = addWorkflowNode(createEmptyWorkflow(), "director", { x: 100, y: 100 });
  const nodeId = added.nodeId!;
  return {
    ...added.workflow,
    nodes: added.workflow.nodes.map((node) => node.id === nodeId
      ? { ...node, directorScene: { directorSceneId: scene.id, shotId, scene } }
      : node),
  };
}

test("directorScene 绑定随 workflow 序列化往返，id 与镜头指针保持", () => {
  const scene = createDirectorScene("雨夜天台预演");
  const workflow = workflowWithDirectorScene(scene);
  const directorNodeId = workflow.nodes.find((node) => node.kind === "director")!.id;

  const restored = parseWorkflow(serializeWorkflow(workflow));
  assert.ok(restored);
  const binding = getWorkflowNode(restored, directorNodeId)?.directorScene;
  assert.equal(binding?.directorSceneId, scene.id);
  assert.equal(binding?.shotId, scene.activeShotId);
  assert.equal(binding?.scene.title, "雨夜天台预演");
  assert.equal(binding?.scene.shots.length, scene.shots.length);
});

test("绑定 id 与 scene.id 不一致时整个节点拒收", () => {
  const scene = createDirectorScene();
  const workflow = workflowWithDirectorScene(scene);
  const tampered = {
    ...workflow,
    nodes: workflow.nodes.map((node) => node.directorScene
      ? { ...node, directorScene: { ...node.directorScene, directorSceneId: "scene_fake" } }
      : node),
  };
  assert.equal(parseWorkflow(JSON.stringify(tampered)), null);
});

test("shotId 不在场景镜头表内时拒收", () => {
  const scene = createDirectorScene();
  const workflow = workflowWithDirectorScene(scene, "shot_ghost");
  assert.equal(parseWorkflow(JSON.stringify(workflow)), null);
});

test("缺 scene 或 scene 形状非法时拒收", () => {
  const scene = createDirectorScene();
  const workflow = workflowWithDirectorScene(scene);
  const missing = {
    ...workflow,
    nodes: workflow.nodes.map((node) => node.directorScene
      ? { ...node, directorScene: { ...node.directorScene, scene: null } }
      : node),
  };
  assert.equal(parseWorkflow(JSON.stringify(missing)), null);

  const badScene = {
    ...workflow,
    nodes: workflow.nodes.map((node) => node.directorScene
      ? { ...node, directorScene: { ...node.directorScene, scene: { ...node.directorScene!.scene, version: 2 } } }
      : node),
  };
  assert.equal(parseWorkflow(JSON.stringify(badScene)), null);
});

test("无 directorScene 的导演节点与旧文档依旧可读", () => {
  const added = addWorkflowNode(createEmptyWorkflow(), "director", { x: 0, y: 0 });
  const restored = parseWorkflow(serializeWorkflow(added.workflow));
  assert.ok(restored);
  assert.equal(getWorkflowNode(restored, added.nodeId!)?.directorScene, undefined);
});
