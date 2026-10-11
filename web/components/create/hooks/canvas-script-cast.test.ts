/** @vitest-environment jsdom */

/**
 * 卡上生成 Cast 自动化：castNames 命中画布角色 → 并入 characterRefs；
 * 未命中 → 建空 character 节点（模拟画布层回执）再挂引用；无 cast 不写回。
 */

import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import type { SceneSection } from "@/lib/zhiying/workflow-types";
import {
  applyScriptCastRefs,
  attachScriptCastEnrichListener,
  dispatchScriptCastEnrich,
  SCRIPT_CAST_ENRICH_EVENT,
} from "./canvas-script-cast";

function sceneWithCast(castNames: string[]): SceneSection {
  return {
    id: "sc_1", heading: "场", synopsis: "", body: "", characterRefs: [],
    shots: [{
      id: "sh_1", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
      visual: "画面", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [], castNames,
    }],
  };
}

function workflowWithScriptAndCharacter() {
  let workflow = createEmptyWorkflow();
  workflow = addWorkflowNode(workflow, "script", { x: 0, y: 0 }).workflow;
  workflow = addWorkflowNode(workflow, "character", { x: 500, y: 0 }, { title: "林晚" }).workflow;
  const script = workflow.nodes.find((n) => n.kind === "script")!;
  const character = workflow.nodes.find((n) => n.kind === "character")!;
  const scenes = [sceneWithCast(["林晚", "陌生人"])];
  workflow = {
    ...workflow,
    nodes: workflow.nodes.map((n) => (n.id === script.id ? { ...n, content: { kind: "script", scenes } } : n)),
  } as WorkflowDocument;
  return { workflow, scriptId: script.id, characterId: character.id, scenes };
}

async function flushUntil(fn: () => boolean, label: string) {
  for (let i = 0; i < 100 && !fn(); i++) {
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.ok(fn(), label);
}

test("命中 + 未命中：并入已有角色 id 并建空节点挂新引用", async () => {
  const { workflow, scriptId, characterId, scenes } = workflowWithScriptAndCharacter();
  // 模拟画布层 quick-asset：收到建节点请求即回执 nodeId。
  const onQuickAsset = (event: Event) => {
    const detail = (event as CustomEvent<{ marker?: string }>).detail;
    window.dispatchEvent(new CustomEvent("zhiying:script-quick-asset-done", {
      detail: { marker: detail?.marker, nodeId: "node_cast_new" },
    }));
  };
  window.addEventListener("zhiying:script-quick-asset", onQuickAsset);
  let current = workflow;
  const setWorkflow = vi.fn((updater: (w: WorkflowDocument) => WorkflowDocument) => { current = updater(current); });
  const pushCanvasSnapshot = vi.fn();
  const setBanner = vi.fn();
  const detach = attachScriptCastEnrichListener({
    workflow, setWorkflow: setWorkflow as never, pushCanvasSnapshot, setBanner: setBanner as never,
  });
  try {
    dispatchScriptCastEnrich(scriptId, scenes);
    await flushUntil(() => setWorkflow.mock.calls.length === 1, "应写回一次");
  } finally {
    detach();
    window.removeEventListener("zhiying:script-quick-asset", onQuickAsset);
  }
  const refs = (current.nodes.find((n) => n.id === scriptId)!.content as { scenes: SceneSection[] }).scenes[0].shots[0].characterRefs;
  assert.deepEqual([...refs].sort(), [characterId, "node_cast_new"].sort());
  assert.equal(pushCanvasSnapshot.mock.calls.length, 1);
  assert.match(String(setBanner.mock.calls[0]?.[0] ?? ""), /已关联 1 个镜头/);
});

test("无 cast 时不写回", async () => {
  const { workflow, scriptId } = workflowWithScriptAndCharacter();
  const setWorkflow = vi.fn();
  const detach = attachScriptCastEnrichListener({ workflow, setWorkflow: setWorkflow as never });
  try {
    dispatchScriptCastEnrich(scriptId, [sceneWithCast([])]);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(setWorkflow.mock.calls.length, 0);
  } finally {
    detach();
  }
});

test("非法 detail 不写回", async () => {
  const { workflow } = workflowWithScriptAndCharacter();
  const setWorkflow = vi.fn();
  const detach = attachScriptCastEnrichListener({ workflow, setWorkflow: setWorkflow as never });
  try {
    window.dispatchEvent(new CustomEvent(SCRIPT_CAST_ENRICH_EVENT, { detail: null }));
    window.dispatchEvent(new CustomEvent(SCRIPT_CAST_ENRICH_EVENT, { detail: { nodeId: "x" } }));
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(setWorkflow.mock.calls.length, 0);
  } finally {
    detach();
  }
});

test("applyScriptCastRefs：非 script 目标原样返回", () => {
  const { workflow, characterId } = workflowWithScriptAndCharacter();
  assert.equal(applyScriptCastRefs(workflow, characterId, { sh_1: ["a"] }), workflow);
});
