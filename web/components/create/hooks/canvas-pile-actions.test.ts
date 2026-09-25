/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";

import { createEmptyWorkflow, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import {
  attachPileCommandListener,
  emitPileMemberOpen,
  emitPileSelection,
  emitPileSendAgent,
  type PileCommandArgs,
} from "./canvas-pile-actions";
import { applyResultLayout } from "./canvas-result-derivation";

/** G2 ③ 堆叠命令总线：事件 → 文档变更（单快照）/ 定位 / Agent 注入。 */

const mediaNode = (id: `node_${string}`, kind: "image" | "video" | "audio" | "text" | "character" = "image"): WorkflowNode =>
  ({ id, kind, title: id, box: { x: 0, y: 0, width: 100, height: 80 } }) as unknown as WorkflowNode;

function harness(workflow: WorkflowDocument) {
  const state = { workflow };
  const args: PileCommandArgs = {
    get workflow() { return state.workflow; },
    setWorkflow: vi.fn((updater) => {
      state.workflow = typeof updater === "function" ? updater(state.workflow) : updater;
    }) as PileCommandArgs["setWorkflow"],
    pushCanvasSnapshot: vi.fn(),
    setBanner: vi.fn(),
    sendSelectionToChat: vi.fn(),
    locateNode: vi.fn(),
    onPiled: vi.fn(),
  };
  const detach = attachPileCommandListener(() => args);
  return { state, args, detach };
}

function withNodes(nodes: WorkflowNode[], groups: WorkflowDocument["groups"] = []): WorkflowDocument {
  return { ...createEmptyWorkflow(), nodes, groups };
}

afterEach(() => {
  window.localStorage.clear();
});

test("PILE_SELECTION：≥2 媒体节点收进 kind:'pile' 折叠组，单快照，选中清理回调", () => {
  const nodes = [mediaNode("node_a"), mediaNode("node_b", "video"), mediaNode("node_c", "text")];
  const { state, args, detach } = harness(withNodes(nodes));
  emitPileSelection(["node_a", "node_b", "node_c"]);
  detach();
  assert.equal((args.pushCanvasSnapshot as ReturnType<typeof vi.fn>).mock.calls.length, 1);
  const pile = state.workflow.groups![0];
  assert.equal(pile.kind, "pile");
  assert.equal(pile.collapsed, true);
  assert.deepEqual(pile.nodeIds, ["node_a", "node_b", "node_c"]);
  // 成员仍是 workflow 真实节点。
  assert.equal(state.workflow.nodes.length, 3);
  assert.deepEqual((args.onPiled as ReturnType<typeof vi.fn>).mock.calls[0]?.[0], ["node_a", "node_b", "node_c"]);
});

test("PILE_SELECTION：非媒体 kind 不计入（<2 有效成员 → 仅 banner）；超 50 → banner 拒收", () => {
  const nodes = [mediaNode("node_a"), mediaNode("node_ch", "character")];
  const { state, args, detach } = harness(withNodes(nodes));
  emitPileSelection(["node_a", "node_ch"]);
  assert.equal(state.workflow.groups!.length, 0);
  assert.equal((args.pushCanvasSnapshot as ReturnType<typeof vi.fn>).mock.calls.length, 0);

  const many = Array.from({ length: 55 }, (_, i) => mediaNode(`node_m${i}` as `node_${string}`));
  const overflow = harness(withNodes(many));
  emitPileSelection(many.map((node) => node.id));
  assert.equal(overflow.state.workflow.groups!.length, 0);
  assert.equal((overflow.args.pushCanvasSnapshot as ReturnType<typeof vi.fn>).mock.calls.length, 0);
  assert.match((overflow.args.setBanner as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0] as string, /50/);
  detach();
  overflow.detach();
});

test("PILE_MEMBER_OPEN：折叠堆叠展开（单快照）+ 定位成员；已展开只定位", () => {
  const nodes = [mediaNode("node_a"), mediaNode("node_b")];
  const pile = { id: "pile_1", title: "堆叠 1", nodeIds: ["node_a", "node_b"] as WorkflowNodeId[], collapsed: true, kind: "pile" as const };
  const { state, args, detach } = harness(withNodes(nodes, [pile]));
  emitPileMemberOpen("pile_1", "node_b");
  assert.equal((args.pushCanvasSnapshot as ReturnType<typeof vi.fn>).mock.calls.length, 1);
  assert.equal(state.workflow.groups![0].collapsed, false);
  assert.deepEqual((args.locateNode as ReturnType<typeof vi.fn>).mock.calls[0]?.[0], "node_b");

  emitPileMemberOpen("pile_1", "node_a");
  assert.equal((args.pushCanvasSnapshot as ReturnType<typeof vi.fn>).mock.calls.length, 1, "已展开不再快照");
  assert.equal((args.locateNode as ReturnType<typeof vi.fn>).mock.calls.length, 2);
  detach();
});

test("PILE_SEND_AGENT：成员 id 全量进 Agent 引用", () => {
  const { args, detach } = harness(withNodes([mediaNode("node_a"), mediaNode("node_b")]));
  emitPileSendAgent(["node_a", "node_b"]);
  detach();
  assert.deepEqual((args.sendSelectionToChat as ReturnType<typeof vi.fn>).mock.calls[0]?.[0], ["node_a", "node_b"]);
});

test("applyResultLayout：resultLayout=pile → 派生结果收进标记折叠堆；spread 不动", () => {
  const source = mediaNode("node_src");
  const derived = [mediaNode("node_d1"), mediaNode("node_d2")].map((node) => ({
    ...node,
    config: { derivedFrom: "node_src" as WorkflowNodeId },
  }));
  const workflow = withNodes([source, ...derived]);

  window.localStorage.setItem("zhiying.canvas.appearance", JSON.stringify({ resultLayout: "spread" }));
  const spread = applyResultLayout(workflow, source);
  assert.equal(spread.groups!.length, 0);

  window.localStorage.setItem("zhiying.canvas.appearance", JSON.stringify({ resultLayout: "pile" }));
  const piled = applyResultLayout(workflow, source);
  const group = piled.groups![0];
  assert.equal(group.kind, "pile");
  assert.equal(group.collapsed, true);
  assert.deepEqual(group.nodeIds, ["node_d1", "node_d2"]);

  // 第 3 份派生入同一堆（id 复用，成员全量重写）。
  const third = { ...mediaNode("node_d3"), config: { derivedFrom: "node_src" as WorkflowNodeId } };
  const grown = applyResultLayout({ ...piled, nodes: [...piled.nodes, third] }, source);
  assert.equal(grown.groups!.length, 1);
  assert.deepEqual(grown.groups![0].nodeIds, ["node_d1", "node_d2", "node_d3"]);
});
