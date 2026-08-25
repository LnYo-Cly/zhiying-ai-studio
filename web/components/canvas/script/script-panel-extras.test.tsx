/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import type { ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";
import { attachQuickAssetListener } from "@/components/create/hooks/canvas-quick-asset";
import { applyCastAutomation, mapBreakdownScenes, type RawBreakdownScene } from "./script-panel-extras";

function harness(workflow: WorkflowDocument) {
  const store = { workflow };
  const setWorkflow = (updater: unknown) => {
    store.workflow = typeof updater === "function"
      ? (updater as (current: WorkflowDocument) => WorkflowDocument)(store.workflow)
      : updater as WorkflowDocument;
  };
  const detach = attachQuickAssetListener({
    workflow,
    setWorkflow,
    setBanner: () => {},
    applyComposerSubmission: () => {},
  });
  return { store, detach };
}

const rawShot = (id: string, cast?: string[]): RawBreakdownScene["shots"][number] => ({
  id, number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static",
  visual: "", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [], ...(cast ? { cast } : {}),
});
const sceneOf = (shots: RawBreakdownScene["shots"]) => ({ id: "sc_1", heading: "INT. 巷口 - 夜", synopsis: "", body: "", characterRefs: [], shots });

test("mapBreakdownScenes：后端 cast → 前端 castNames", () => {
  const [scene] = mapBreakdownScenes([sceneOf([rawShot("sh_1", ["林晚"]), rawShot("sh_2")])]);
  assert.deepEqual(scene.shots[0].castNames, ["林晚"]);
  assert.equal(scene.shots[1].castNames, undefined);
});

test("applyCastAutomation：命中并引用、未命中建空 character 节点再挂、引用去重一次落地", async () => {
  const seeded = addWorkflowNode(createEmptyWorkflow(), "script", { x: 600, y: 300 }, { title: "脚本" });
  const existing = addWorkflowNode(seeded.workflow, "character", { x: 100, y: 100 }, { title: "林晚" });
  const { store, detach } = harness(existing.workflow);
  const content: ScriptNodeContentV2 = {
    kind: "script",
    scenes: [{
      id: "sc_1", heading: "h", synopsis: "", body: "", characterRefs: [],
      shots: [
        { id: "sh_1", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [existing.nodeId as string], castNames: ["林晚", "陈默"] },
        { id: "sh_2", number: 2, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [] },
      ],
    }],
  };
  let out: ScriptNodeContentV2;
  try {
    out = await applyCastAutomation(content, store.workflow.nodes.filter((n) => n.kind === "character"), seeded.nodeId!);
  } finally { detach(); }

  const created = store.workflow.nodes.find((n) => n.kind === "character" && n.title === "陈默");
  assert.ok(created, "未命中名自动建空 character 节点");
  assert.equal(created.status, "default"); // 不生成：零积分
  // sh_1：已有引用 + 命中（同名去重）+ 新建节点，一次落地
  assert.deepEqual(out.scenes[0].shots[0].characterRefs, [existing.nodeId, created.id]);
  assert.deepEqual(out.scenes[0].shots[1].characterRefs, []); // 无 cast 的镜不动
});
