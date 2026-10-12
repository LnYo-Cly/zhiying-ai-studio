/** @vitest-environment jsdom */

/** 动作拆分 12 宫格：每镜 spawn 图片节点 + 参考边回连；已存在跳过。 */

import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { SceneSection } from "@/lib/zhiying/workflow-types";
import {
  assembleActionBoardPrompt,
  attachScriptActionBoardsListener,
  dispatchScriptActionBoards,
} from "./canvas-script-action-boards";

function workflowWithScript(): { workflow: WorkflowDocument; scriptId: WorkflowNodeId } {
  let workflow = createEmptyWorkflow();
  workflow = addWorkflowNode(workflow, "script", { x: 0, y: 0 }).workflow;
  const script = workflow.nodes.find((n) => n.kind === "script")!;
  const scenes: SceneSection[] = [{
    id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [],
    shots: [1, 2].map((i) => ({
      id: `sh_${i}`, number: i, shotSize: "MS" as const, cameraAngle: "eye" as const,
      cameraMove: "static" as const, visual: `画面${i}`, dialogue: "", sfx: "",
      durationSeconds: 5, characterRefs: [],
    })),
  }];
  workflow = {
    ...workflow,
    nodes: workflow.nodes.map((n) => (n.id === script.id ? { ...n, content: { kind: "script", scenes } } : n)),
  } as WorkflowDocument;
  return { workflow, scriptId: script.id };
}

test("提示词含 12 格版式 + 镜号剧情 + 动作时序", () => {
  const prompt = assembleActionBoardPrompt({
    id: "sh_1", number: 3, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
    visual: "少女奔跑", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: ["c1"],
    castNames: ["阿月"],
  });
  assert.match(prompt, /3 列 4 行/);
  assert.match(prompt, /镜头 3/);
  assert.match(prompt, /少女奔跑/);
  assert.match(prompt, /阿月/);
  assert.match(prompt, /起势.*落点/);
});

test("空 visual 回落台词再回落默认", () => {
  const base = {
    id: "sh_1", number: 1, shotSize: "MS" as const, cameraAngle: "eye" as const,
    cameraMove: "static" as const, sfx: "", durationSeconds: 5, characterRefs: [],
  };
  assert.match(assembleActionBoardPrompt({ ...base, visual: "", dialogue: "你好" }), /你好/);
  assert.match(assembleActionBoardPrompt({ ...base, visual: "", dialogue: "" }), /补全动作/);
});

test("每镜 spawn 图片节点 + 参考边 + banner", () => {
  const { workflow, scriptId } = workflowWithScript();
  let current = workflow;
  const setBanner = vi.fn();
  const detach = attachScriptActionBoardsListener({
    workflow,
    setWorkflow: (updater) => { current = typeof updater === "function" ? updater(current) : updater; },
    setBanner: setBanner as never,
  });
  try {
    dispatchScriptActionBoards(scriptId);
    const boards = current.nodes.filter((n) => n.kind === "image");
    assert.equal(boards.length, 2);
    assert.ok(boards.every((n) => n.title.includes("动作板")));
    assert.ok(boards.every((n) => (n.config as Record<string, string>).actionBoardShotId?.startsWith("sh_")));
    for (const board of boards) {
      assert.ok(current.edges.some((e) => e.source.nodeId === scriptId && e.target.nodeId === board.id), "应连参考边");
    }
    assert.match(String(setBanner.mock.calls[0]?.[0] ?? ""), /已创建 2 个动作拆分板/);
  } finally {
    detach();
  }
});

test("已存在动作板跳过不重复建", () => {
  const { workflow, scriptId } = workflowWithScript();
  const marked = {
    ...workflow,
    nodes: [...workflow.nodes, ...addWorkflowNode(workflow, "image", { x: 500, y: 0 }, { config: { actionBoardShotId: "sh_1" } }).workflow.nodes.slice(-1)],
  } as WorkflowDocument;
  let current = marked;
  const setBanner = vi.fn();
  const detach = attachScriptActionBoardsListener({
    workflow: marked,
    setWorkflow: (updater) => { current = typeof updater === "function" ? updater(current) : updater; },
    setBanner: setBanner as never,
  });
  try {
    dispatchScriptActionBoards(scriptId);
    const boards = current.nodes.filter((n) => n.kind === "image");
    assert.equal(boards.length, 2);
    assert.match(String(setBanner.mock.calls[0]?.[0] ?? ""), /已创建 1 个动作拆分板/);
  } finally {
    detach();
  }
});
