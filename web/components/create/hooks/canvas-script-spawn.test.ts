/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import type { ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";
import { attachScriptSpawnListener } from "./canvas-script-spawn";

vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  listComposerModels: vi.fn(async () => []),
  quoteComposer: vi.fn(async () => ({ quoteId: "q_1" })),
  submitComposer: vi.fn(async () => ({ submissionId: "sub_1", status: "queued" })),
}));

function scriptWorkflow(): WorkflowDocument {
  const content: ScriptNodeContentV2 = {
    kind: "script",
    scenes: [{
      id: "sc_1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [],
      shots: [
        { id: "sh_aaaa", number: 1, shotSize: "WS", cameraAngle: "eye", cameraMove: "static", visual: "少女站在天台边缘", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [] },
        { id: "sh_bbbb", number: 2, shotSize: "CU", cameraAngle: "low", cameraMove: "dolly-in", visual: "风掀起衣角", dialogue: "", sfx: "", durationSeconds: 4, characterRefs: [] },
      ],
    }],
  };
  const seeded = addWorkflowNode(createEmptyWorkflow(), "script", { x: 500, y: 300 }, { content });
  assert.ok(seeded.nodeId);
  return seeded.workflow;
}

function spawnDetail(shotId: string) {
  return {
    kind: "image" as const, prompt: "测试画面", clientRequestId: `req_${shotId}`,
    shotId, sceneId: "sc_1",
  };
}

test("并发 spawn：两节点都落图、位置不同、两条 result 边、firstFrameNodeId 各自回写正确", async () => {
  const base = scriptWorkflow();
  const scriptNodeId = base.nodes.find((n) => n.kind === "script")!.id;
  const store = { workflow: base };
  const setWorkflow = (updater: unknown) => {
    store.workflow = typeof updater === "function"
      ? (updater as (current: WorkflowDocument) => WorkflowDocument)(store.workflow)
      : updater as WorkflowDocument;
  };
  const selected: string[] = [];
  const dones: Array<{ marker?: string; nodeId?: string }> = [];
  window.addEventListener("zhiying:script-spawn-done", (e) => { dones.push((e as CustomEvent).detail); });
  const detach = attachScriptSpawnListener({
    workflow: base, setWorkflow,
    setSelectedNodeId: (id) => { if (typeof id === "string") selected.push(id); },
    setBanner: () => undefined,
    applyComposerSubmission: () => undefined,
  });

  try {
    // 同一 tick 连发两个 spawn（image 并发 2 的真实形态）：图变更全部走函数式更新，不得互覆盖
    window.dispatchEvent(new CustomEvent("zhiying:script-spawn", { detail: { ...spawnDetail("sh_aaaa"), scriptNodeId, marker: "spawn_req_sh_aaaa" } }));
    window.dispatchEvent(new CustomEvent("zhiying:script-spawn", { detail: { ...spawnDetail("sh_bbbb"), scriptNodeId, marker: "spawn_req_sh_bbbb" } }));

    await vi.waitFor(() => assert.equal(dones.length, 2));
  } finally {
    detach();
  }

  // 两个媒体节点都在（后写不覆盖前写）
  const mediaNodes = store.workflow.nodes.filter((n) => n.kind === "image");
  assert.equal(mediaNodes.length, 2);
  // 位置不同（index 基于实时边数：0/1 两列交错）
  const [posA, posB] = mediaNodes.map((n) => ({ x: n.box.x, y: n.box.y }));
  assert.notDeepEqual(posA, posB);
  // 两条 result 边，note 各自指向 shotId，target 互异
  const resultEdges = store.workflow.edges.filter((e) => e.kind === "result" && e.source.nodeId === scriptNodeId);
  assert.equal(resultEdges.length, 2);
  const notes = resultEdges.map((e) => e.note).sort();
  assert.deepEqual(notes, ["sh_aaaa", "sh_bbbb"]);
  assert.notEqual(resultEdges[0].target.nodeId, resultEdges[1].target.nodeId);
  // firstFrameNodeId 回写指向真实存在的节点（无幽灵引用）
  const script = store.workflow.nodes.find((n) => n.id === scriptNodeId)!;
  const shots = (script.content as ScriptNodeContentV2).scenes[0].shots;
  const frameA = shots.find((s) => s.id === "sh_aaaa")!.firstFrameNodeId;
  const frameB = shots.find((s) => s.id === "sh_bbbb")!.firstFrameNodeId;
  assert.ok(frameA && store.workflow.nodes.some((n) => n.id === frameA));
  assert.ok(frameB && store.workflow.nodes.some((n) => n.id === frameB));
  assert.notEqual(frameA, frameB);
  // done 回执的 nodeId 与回写一致
  assert.ok(dones.every((d) => d.nodeId && store.workflow.nodes.some((n) => n.id === d.nodeId)));
});
