import assert from "node:assert/strict";
import { test } from "vitest";

import { buildWorkspaceOpsFromAgent } from "./agent-workspace-ops";
import { applyWorkspaceOps } from "@/lib/zhiying/workspace-ops";
import type { AgentOperation } from "@/lib/zhiying/agent-operation-model";
import type { WorldbookEntry } from "@/lib/zhiying/worldbook-model";
import { addWorkflowNode, createSeedWorkflow } from "@/lib/zhiying/workflow-model";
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

// ---------- W2b：目标消解降级链 + pending 两阶段 ----------

test("update-node:无 id 时按名称消解并记 via=name", () => {
  const snap = snapshot();
  const scene = snap.workflow.nodes.find((node) => node.kind === "scene");
  assert.ok(scene);

  const op: AgentOperation = {
    id: "op_name",
    kind: "update-node",
    title: "更新场景",
    summary: "",
    targetNodeName: scene.title,
    payload: { status: "success" },
    confirmRequired: false,
  };
  const planned = buildWorkspaceOpsFromAgent([op], snap, null, readString);

  assert.equal(planned.ops.length, 1);
  assert.deepEqual(planned.ops[0], { kind: "update-node", nodeId: scene.id, status: "success", title: "", summary: "" });
  const record = planned.resolutions.find((item) => item.opId === "op_name");
  assert.equal(record?.outcome, "applied");
  assert.equal(record?.via, "name");
});

test("update-node:无 id 无名称时回落当前选中（安全上下文）", () => {
  const snap = snapshot();
  const image = snap.workflow.nodes.find((node) => node.kind === "image");
  assert.ok(image);

  const op: AgentOperation = {
    id: "op_ctx", kind: "update-node", title: "更新", summary: "",
    targetNodeId: "node_not_exist" as never,
    payload: {}, confirmRequired: false,
  };
  const planned = buildWorkspaceOpsFromAgent([op], snap, image.id, readString);

  assert.equal(planned.ops.length, 1);
  assert.equal((planned.ops[0] as { nodeId: string }).nodeId, image.id);
  assert.equal(planned.resolutions[0]?.via, "context");
});

test("delete-node:消解失败不做上下文兜底，回执可读且不删任何节点", () => {
  const snap = snapshot();
  const before = snap.workflow.nodes.length;
  const image = snap.workflow.nodes.find((node) => node.kind === "image");
  assert.ok(image);

  const op: AgentOperation = {
    id: "op_del", kind: "delete-node", title: "删节点", summary: "",
    targetNodeId: "node_ghost" as never, confirmRequired: false,
  };
  const planned = buildWorkspaceOpsFromAgent([op], snap, image.id, readString);

  assert.equal(planned.ops.length, 0, "删类禁止上下文兜底——选中节点不能被误删");
  assert.equal(planned.skipped, 1);
  const record = planned.resolutions.find((item) => item.opId === "op_del");
  assert.equal(record?.outcome, "skipped");
  assert.match(record?.note ?? "", /找不到目标节点「node_ghost」/);
  const next = applyWorkspaceOps(snap, planned.ops);
  assert.equal(next.workflow.nodes.length, before);
});

test("链式证据:连线引用未物化节点→先 pending，add 落地后补执行命中", () => {
  const snap = snapshot();
  const source = snap.workflow.nodes.find((node) => node.kind === "scene");
  assert.ok(source);

  // 顺序故意倒置：连线在前、落点在后——第二操作先 pending 后命中。
  const ops: AgentOperation[] = [
    {
      id: "op_link", kind: "connect-nodes", title: "连线", summary: "场景→新镜头",
      sourceNodeId: source.id, targetNodeName: "新镜头", confirmRequired: false,
    },
    {
      id: "op_add", kind: "add-node", title: "新增视频", summary: "",
      nodeKind: "video", payload: { title: "新镜头" }, confirmRequired: false,
    },
  ];
  const planned = buildWorkspaceOpsFromAgent(ops, snap, null, readString);

  assert.equal(planned.ops.length, 2);
  assert.equal(planned.ops[0].kind, "add-node", "add 先行物化");
  assert.equal(planned.ops[1].kind, "connect-nodes", "pending 消解后补执行");

  const link = planned.resolutions.find((item) => item.opId === "op_link");
  assert.equal(link?.outcome, "pending-resolved");
  assert.equal(link?.via, "name");
  assert.match(link?.note ?? "", /补执行/);

  // 端到端：应用后新节点真实落画布、连线真实存在。
  const next = applyWorkspaceOps(snap, planned.ops);
  const created = next.workflow.nodes.find((node) => node.title === "新镜头");
  assert.ok(created);
  const connect = planned.ops[1] as { sourceNodeId: string; targetNodeId: string };
  assert.equal(connect.targetNodeId, created.id);
  assert.ok(next.workflow.edges.some((edge) => edge.source.nodeId === source.id && edge.target.nodeId === created.id));
});

test("pending 始终未命中:补执行失败记可读回执（含引用名）", () => {
  const snap = snapshot();
  const source = snap.workflow.nodes.find((node) => node.kind === "scene");
  assert.ok(source);

  // 无选中、无新增——pending 二轮消解后目标仍不存在，记 skipped + 可读回执。
  const ops: AgentOperation[] = [
    {
      id: "op_link_ghost", kind: "connect-nodes", title: "连线", summary: "",
      sourceNodeId: source.id, targetNodeName: "幽灵节点", confirmRequired: false,
    },
  ];
  const planned = buildWorkspaceOpsFromAgent(ops, snap, null, readString);

  assert.equal(planned.ops.length, 0);
  assert.equal(planned.skipped, 1);
  assert.deepEqual(planned.skippedKinds, ["connect-nodes"]);
  const record = planned.resolutions.find((item) => item.opId === "op_link_ghost");
  assert.equal(record?.outcome, "skipped");
  assert.match(record?.note ?? "", /幽灵节点/);
});

test("名称歧义:子串命中多个节点→跳过并列出候选，不静默挑一个", () => {
  const snap = snapshot();
  let workflow = snap.workflow;
  for (const title of ["分镜一", "分镜二"]) {
    const inserted = addWorkflowNode(workflow, "text", { x: 0, y: 0 }, { title });
    workflow = inserted.workflow;
  }
  const snap2 = { ...snap, workflow };

  const op: AgentOperation = {
    id: "op_amb", kind: "update-node", title: "更新", summary: "",
    targetNodeName: "分镜", payload: {}, confirmRequired: false,
  };
  const planned = buildWorkspaceOpsFromAgent([op], snap2, null, readString);

  assert.equal(planned.ops.length, 0);
  assert.equal(planned.skipped, 1);
  const record = planned.resolutions.find((item) => item.opId === "op_amb");
  assert.equal(record?.outcome, "skipped");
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
