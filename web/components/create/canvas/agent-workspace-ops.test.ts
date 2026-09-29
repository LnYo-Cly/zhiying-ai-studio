import assert from "node:assert/strict";
import { test } from "vitest";

import { buildWorkspaceOpsFromAgent } from "./agent-workspace-ops";
import { applyWorkspaceOps } from "@/lib/zhiying/workspace-ops";
import type { AgentOperation } from "@/lib/zhiying/agent-operation-model";
import type { WorldbookEntry } from "@/lib/zhiying/worldbook-model";
import { createSeedWorkflow } from "@/lib/zhiying/workflow-model";
import { createDefaultWorldbook } from "@/lib/zhiying/worldbook-model";

function snapshot() {
  const workflow = createSeedWorkflow("agent ops");
  return { workflow, worldbook: createDefaultWorldbook(workflow.projectId) };
}

const readString = (value: unknown) => (typeof value === "string" ? value : "");

test("connect-nodes maps to the shared connect-nodes workspace op", () => {
  const snap = snapshot();
  const scene = snap.workflow.nodes.find((node) => node.kind === "scene");
  const image = snap.workflow.nodes.find((node) => node.kind === "image");
  assert.ok(scene && image);

  const op: AgentOperation = {
    id: "op_1",
    kind: "connect-nodes",
    title: "连接节点",
    summary: "场景到参考图",
    sourceNodeId: scene.id,
    targetNodeId: image.id,
    confirmRequired: false,
  };
  const planned = buildWorkspaceOpsFromAgent([op], snap, null, () => "");

  assert.equal(planned.ops.length, 1);
  assert.deepEqual(planned.ops[0], { kind: "connect-nodes", sourceNodeId: scene.id, targetNodeId: image.id, edgeKind: undefined });
  assert.ok(planned.touchedNodeIds.has(scene.id) && planned.touchedNodeIds.has(image.id));
});

test("select-nodes plans selection without mutating workflow ops", () => {
  const snap = snapshot();
  const scene = snap.workflow.nodes.find((node) => node.kind === "scene");
  assert.ok(scene);

  const op: AgentOperation = {
    id: "op_2",
    kind: "select-nodes",
    title: "选中节点",
    summary: "定位到场景卡",
    targetNodeId: scene.id,
    confirmRequired: false,
  };
  const planned = buildWorkspaceOpsFromAgent([op], snap, null, readString);

  assert.equal(planned.ops.length, 0, "select is a selection effect, not a workflow mutation");
  assert.deepEqual(planned.selection, { kind: "set", nodeId: scene.id });
  assert.ok(planned.touchedNodeIds.has(scene.id));
});

test("upsert-worldbook-entry lands in the worldbook document via apply", () => {
  const snap = snapshot();
  const op: AgentOperation = {
    id: "op_wb",
    kind: "upsert-worldbook-entry",
    title: "世界书·林晚",
    summary: "冷峻黑发的调查员",
    payload: {
      entry: { kind: "character", title: "林晚", summary: "冷峻黑发的调查员", details: "黑色短发", tags: ["主角", 7], hard: true },
    },
    confirmRequired: false,
  };

  const planned = buildWorkspaceOpsFromAgent([op], snap, null, readString);
  assert.equal(planned.ops.length, 1);
  assert.equal(planned.ops[0].kind, "upsert-worldbook-entry");

  const next = applyWorkspaceOps(snap, planned.ops);
  const entry = next.worldbook.entries.find((item) => item.title === "林晚");
  assert.ok(entry, "worldbook entry must land in the project document");
  assert.equal(entry.kind, "character");
  assert.equal(entry.hard, true);
  assert.deepEqual(entry.tags, ["主角"], "non-string tags are filtered out");
  assert.ok(entry.id && entry.updatedAt);
});

test("unplannable timeline ops are counted as skipped with their kinds", () => {
  const snap = snapshot();
  const ops: AgentOperation[] = [
    { id: "op_ok", kind: "add-node", title: "加镜头", summary: "", nodeKind: "video", confirmRequired: false },
    // 目标节点不存在（等价于“删已删 clip”的宿主不可达情形）：计 skipped，不落 op。
    {
      id: "op_gone",
      kind: "timeline.removeClips",
      title: "删 clip",
      summary: "",
      targetNodeId: "node_missing",
      payload: { clipIds: ["clip_gone"] },
      confirmRequired: false,
    },
  ];

  const planned = buildWorkspaceOpsFromAgent(ops, snap, null, readString);
  assert.equal(planned.ops.length, 1, "only the plannable op survives");
  assert.equal(planned.skipped, 1);
  assert.deepEqual(planned.skippedKinds, ["timeline.removeClips"],
    "the approval receipt must carry the skipped op kind for persistence");
});

test("upsert-worldbook-entry with an unknown entry kind falls back to rule", () => {
  const snap = snapshot();
  const op: AgentOperation = {
    id: "op_wb2",
    kind: "upsert-worldbook-entry",
    title: "世界书·视觉基调",
    summary: "竖屏构图",
    payload: { entry: { kind: "addWorldbookEntry", title: "视觉基调", summary: "竖屏构图" } },
    confirmRequired: false,
  };

  const planned = buildWorkspaceOpsFromAgent([op], snap, null, readString);
  const entry = (planned.ops[0] as { kind: "upsert-worldbook-entry"; entry: WorldbookEntry }).entry;
  assert.equal(entry.kind, "rule");
  assert.equal(entry.hard, true, "rule entries default to hard per worldbook convention");
});
