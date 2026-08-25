/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";

import { createEmptyWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import type { ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";
import { agentSkillPrompt, AGENT_TO_SCRIPT_EVENT, attachAgentToScriptListener } from "./canvas-agent-to-script";

test("agent-to-script：建 script 节点预填 screenplay+首场 body，选中并打开抽屉", () => {
  const store = { workflow: createEmptyWorkflow() as WorkflowDocument };
  const selected: string[] = [];
  const detailed: string[] = [];
  const banners: string[] = [];
  const detach = attachAgentToScriptListener({
    workflow: store.workflow,
    setWorkflow: (next) => { store.workflow = typeof next === "function" ? next(store.workflow) : next; },
    setSelectedNodeId: (id) => { if (typeof id === "string") selected.push(id); },
    setDetailNodeId: (id) => { if (typeof id === "string") detailed.push(id); },
    setBanner: (message) => banners.push(message),
  });

  const text = "INT. 天台 - 夜\n少女站在天台边缘，风掀起衣角。";
  try {
    window.dispatchEvent(new CustomEvent(AGENT_TO_SCRIPT_EVENT, { detail: { text } }));
  } finally {
    detach();
  }

  const node = store.workflow.nodes.find((n) => n.kind === "script");
  assert.ok(node, "应新建 script 节点");
  const content = node.content as ScriptNodeContentV2;
  assert.equal(content.kind, "script");
  assert.equal(content.screenplay?.source, text);
  assert.equal(content.scenes.length, 1);
  assert.equal(content.scenes[0].body, text);
  assert.equal(content.scenes[0].heading, "INT. 天台 - 夜");
  assert.deepEqual(content.scenes[0].shots, []);
  // 节点被选中且详情抽屉被打开（同一新节点 id）
  assert.deepEqual(selected, [node.id]);
  assert.deepEqual(detailed, [node.id]);
  assert.ok(banners.length === 1);
});

test("agent-to-script：空文本不建节点", () => {
  const store = { workflow: createEmptyWorkflow() as WorkflowDocument };
  const detach = attachAgentToScriptListener({
    workflow: store.workflow,
    setWorkflow: (next) => { store.workflow = typeof next === "function" ? next(store.workflow) : next; },
    setSelectedNodeId: () => undefined,
    setDetailNodeId: () => undefined,
    setBanner: () => undefined,
  });
  const before = store.workflow.nodes.length;
  try {
    window.dispatchEvent(new CustomEvent(AGENT_TO_SCRIPT_EVENT, { detail: { text: "   " } }));
  } finally {
    detach();
  }
  assert.equal(store.workflow.nodes.length, before);
});

test("agentSkillPrompt：镜头脚本 Skill 给结构化剧本引导，其余 Skill 维持通用模板", () => {
  const shot = agentSkillPrompt("skill_shot_script", "镜头脚本");
  assert.match(shot, /剧本格式|场景头/u);
  assert.equal(agentSkillPrompt("skill_storyboard_planner", "分镜规划"), "使用技能「分镜规划」帮我开始创作");
});
