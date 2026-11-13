import assert from "node:assert/strict";
import { test } from "vitest";

import {
  applyGroupDrop,
  createEmptyWorkflow,
  dissolveNodeGroup,
  findDropTargetGroupId,
  pruneGroupMemberships,
  removeWorkflowNode,
  renameNodeGroup,
  setGroupCollapsed,
  deriveStoryboardOrder,
  GROUP_FRAME_PADDING,
  GROUP_INNER_PADDING,
  type NodeGroup,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "./workflow-model";

/** 组 ops 纯函数层（P2 U1）：中心点命中 / 24px 内衬钳制 / 平面单归属 / 组不可入组。 */

const node = (id: `node_${string}`, x: number, y: number, width = 100, height = 80): WorkflowNode =>
  ({ id, kind: "text", title: id, box: { x, y, width, height } }) as unknown as WorkflowNode;

const group = (id: string, title: string, nodeIds: `node_${string}`[]): NodeGroup => ({
  id,
  title,
  nodeIds,
  collapsed: false,
});

function withNodes(members: WorkflowNode[], groups: NodeGroup[] = []): WorkflowDocument {
  const empty = createEmptyWorkflow();
  return { ...empty, nodes: [...empty.nodes, ...members], groups };
}

test("findDropTargetGroupId 按中心点命中组框，多组重叠取渲染序最上", () => {
  const n1 = node("node_1", 0, 0);
  const n2 = node("node_2", 500, 400);
  const g1 = group("g1", "组 1", ["node_1"]);
  const g2 = group("g2", "组 2", ["node_2"]);
  const doc = withNodes([n1, n2], [g1, g2]);
  const index = new Map(doc.nodes.map((item) => [item.id, item] as const));

  // g1 组框 = node_1 盒外扩 10：x[-10,110] y[-10,90]；g2 框 x[490,610] y[390,490]。
  // 拖 node_3 落点 (20,20) → 中心 (70,60) 命中 g1。
  const n3 = node("node_3", 800, 800);
  index.set(n3.id, n3);
  assert.equal(
    findDropTargetGroupId(doc.groups!, index, [{ id: n3.id, from: { x: 800, y: 800 }, to: { x: 20, y: 20 } }]),
    "g1",
  );
  // 中心点落到两组框外 → null
  assert.equal(
    findDropTargetGroupId(doc.groups!, index, [{ id: n3.id, from: { x: 800, y: 800 }, to: { x: 300, y: 300 } }]),
    null,
  );
  // 叠放场景：把 g2 成员挪到与 g1 框重叠，中心点同中两组 → 取数组靠后（渲染更上）的 g2。
  const overlap = node("node_2", 30, 20);
  const overlapIndex = new Map(index);
  overlapIndex.set(overlap.id, overlap);
  const stacked = [g1, { ...g2, nodeIds: ["node_2" as WorkflowNodeId] }];
  assert.equal(
    findDropTargetGroupId(stacked, overlapIndex, [{ id: n3.id, from: { x: 800, y: 800 }, to: { x: 10, y: 10 } }]),
    "g2",
  );
});

test("applyGroupDrop：落点中心在组框内 → nodeIds 追加且位置提交", () => {
  const n1 = node("node_1", 0, 0);
  const n2 = node("node_2", 400, 400);
  const doc = withNodes([n1, n2], [group("g1", "组 1", ["node_1"])]);

  const next = applyGroupDrop(doc, [{ id: "node_2", from: { x: 400, y: 400 }, to: { x: 30, y: 20 } }]);
  const g = next.groups!.find((item) => item.id === "g1")!;
  assert.deepEqual(g.nodeIds, ["node_1", "node_2"]);
  const moved = next.nodes.find((item) => item.id === "node_2")!;
  // 并集 (30,20,100,80) 比内衬区（框内收 24px → x[14,86] y[14,66]）宽 → 左/上对齐到 inner。
  assert.equal(moved.box.x, -GROUP_FRAME_PADDING + GROUP_INNER_PADDING);
  assert.equal(moved.box.y, -GROUP_FRAME_PADDING + GROUP_INNER_PADDING);
});

test("applyGroupDrop：24px 内边距钳制只对新入组成员生效", () => {
  // 两个成员组成较大的组框，让一个能放进内衬区的节点落到越界处，验证最小平移。
  const n1 = node("node_1", 0, 0);
  const n2 = node("node_2", 300, 0);
  const g1 = group("g1", "组 1", ["node_1", "node_2"]);
  const n3 = node("node_3", 40, 20, 40, 20);
  const doc = withNodes([n1, n2, n3], [g1]);

  // 组框 = union(0,0..400,80) 外扩 10 → x[-10,410] y[-10,90]；内衬区 x[14,386] y[14,66]。
  // node_3 落 (370,20)：中心 (390,30) 命中组框；union(370,20,40,20) 右边越出 inner(386) → 左移回。
  const next = applyGroupDrop(doc, [{ id: "node_3", from: { x: 40, y: 20 }, to: { x: 370, y: 20 } }]);
  const moved = next.nodes.find((item) => item.id === "node_3")!;
  assert.equal(moved.box.x + moved.box.width, 410 - GROUP_INNER_PADDING);
  assert.equal(moved.box.y, 20);
  // 留在原组的成员（node_1/node_2 未动）不钳制——位置保持。
  assert.equal(next.nodes.find((item) => item.id === "node_1")!.box.x, 0);
});

test("applyGroupDrop：拖出组框 → 自动移出组籍；跨组转移只保留单归属", () => {
  const n1 = node("node_1", 0, 0);
  const n2 = node("node_2", 0, 200);
  const n3 = node("node_3", 600, 600);
  const g1 = group("g1", "组 1", ["node_1", "node_2"]);
  const g2 = group("g2", "组 2", ["node_3"]);
  const doc = withNodes([n1, n2, n3], [g1, g2]);

  // node_1 中心拖到任何组框外 → 移出 g1（g1 仍有 node_2，保留）。
  const out = applyGroupDrop(doc, [{ id: "node_1", from: { x: 0, y: 0 }, to: { x: 900, y: 900 } }]);
  assert.deepEqual(out.groups!.find((item) => item.id === "g1")!.nodeIds, ["node_2"]);

  // node_2 中心落到 g2 框内（g2 框 = node_3 外扩 10 → x[590,710] y[590,690]）→ 从 g1 转进 g2。
  const moved = applyGroupDrop(doc, [{ id: "node_2", from: { x: 0, y: 200 }, to: { x: 600, y: 600 } }]);
  const nextG1 = moved.groups!.find((item) => item.id === "g1")!;
  const nextG2 = moved.groups!.find((item) => item.id === "g2")!;
  assert.deepEqual(nextG1.nodeIds, ["node_1"]);
  assert.ok(nextG2.nodeIds.includes("node_2"));
  assert.ok(nextG2.nodeIds.includes("node_3"));
});

test("applyGroupDrop：整组平移不改组籍，且组本身不可作为投放目标（组不可入组）", () => {
  const n1 = node("node_1", 0, 0);
  const n2 = node("node_2", 0, 200);
  const n3 = node("node_3", 600, 600);
  const g1 = group("g1", "组 1", ["node_1", "node_2"]);
  const g2 = group("g2", "组 2", ["node_3"]);
  const doc = withNodes([n1, n2, n3], [g1, g2]);
  const index = new Map(doc.nodes.map((item) => [item.id, item] as const));

  // 整组 g1 拖到 g2 框上空：预览与提交都不能把 g1 投进 g2。
  const moves = [
    { id: "node_1" as WorkflowNodeId, from: { x: 0, y: 0 }, to: { x: 590, y: 590 } },
    { id: "node_2" as WorkflowNodeId, from: { x: 0, y: 200 }, to: { x: 590, y: 790 } },
  ];
  assert.equal(findDropTargetGroupId(doc.groups!, index, moves), null);
  const next = applyGroupDrop(doc, moves);
  const g1After = next.groups!.find((item) => item.id === "g1")!;
  assert.deepEqual(g1After.nodeIds, ["node_1", "node_2"]);
  assert.equal(next.nodes.find((item) => item.id === "node_1")!.box.x, 590);

  // 单成员组被整体拖动同理：node_3 是 g2 唯一成员 → 始终算整组平移，不会投进 g1。
  const lone = applyGroupDrop(doc, [{ id: "node_3", from: { x: 600, y: 600 }, to: { x: 10, y: 10 } }]);
  assert.deepEqual(lone.groups!.find((item) => item.id === "g2")!.nodeIds, ["node_3"]);
});

test("applyGroupDrop：清掉 nodeIds 里的失效引用", () => {
  const n1 = node("node_1", 0, 0);
  const n2 = node("node_2", 400, 400);
  const doc = withNodes([n1, n2], [group("g1", "组 1", ["node_1", "node_ghost"])]);

  const next = applyGroupDrop(doc, [{ id: "node_2", from: { x: 400, y: 400 }, to: { x: 30, y: 20 } }]);
  assert.deepEqual(next.groups!.find((item) => item.id === "g1")!.nodeIds, ["node_1", "node_2"]);
});

test("pruneGroupMemberships：删除节点清组籍，空组移除", () => {
  const n1 = node("node_1", 0, 0);
  const n2 = node("node_2", 0, 200);
  const n3 = node("node_3", 600, 600);
  const doc = withNodes([n1, n2, n3], [group("g1", "组 1", ["node_1", "node_2"]), group("g2", "组 2", ["node_3"])]);

  const pruned = pruneGroupMemberships(doc, new Set<WorkflowNodeId>(["node_2", "node_3"]));
  assert.deepEqual(pruned.groups!.find((item) => item.id === "g1")!.nodeIds, ["node_1"]);
  assert.equal(pruned.groups!.some((item) => item.id === "g2"), false);

  // removeWorkflowNode 同路径：删到最后一个成员时组消失。
  const removed = removeWorkflowNode(withNodes([n3], [group("g3", "组 3", ["node_3"])]), "node_3");
  assert.deepEqual(removed.groups, []);
});

test("setGroupCollapsed：只翻标志位，成员引用与节点几何不动", () => {
  const n1 = node("node_1", 10, 20);
  const n2 = node("node_2", 400, 400);
  const doc = withNodes([n1, n2], [group("g1", "组 1", ["node_1", "node_2"])]);

  const collapsed = setGroupCollapsed(doc, "g1", true);
  assert.equal(collapsed.groups![0].collapsed, true);
  assert.deepEqual(collapsed.groups![0].nodeIds, ["node_1", "node_2"]);
  assert.equal(collapsed.nodes.find((item) => item.id === "node_1")!.box.x, 10);

  // 同值幂等：已折叠再折返回原文档；展开后字段还原。
  assert.equal(setGroupCollapsed(collapsed, "g1", true), collapsed);
  assert.equal(setGroupCollapsed(collapsed, "g1", false).groups![0].collapsed, false);
  // 不存在的组 id 原样返回（无写）。
  assert.equal(setGroupCollapsed(doc, "g_ghost", true), doc);
});

test("dissolveNodeGroup：移除组记录，成员节点保留", () => {
  const n1 = node("node_1", 0, 0);
  const n2 = node("node_2", 0, 200);
  const n3 = node("node_3", 600, 600);
  const doc = withNodes([n1, n2, n3], [group("g1", "组 1", ["node_1", "node_2"]), group("g2", "组 2", ["node_3"])]);

  const next = dissolveNodeGroup(doc, "g1");
  assert.equal(next.groups!.some((item) => item.id === "g1"), false);
  assert.equal(next.groups!.length, 1);
  assert.equal(next.nodes.length, doc.nodes.length);
  // 不存在的组原样返回。
  assert.equal(dissolveNodeGroup(doc, "g_ghost"), doc);
});

test("renameNodeGroup：改名生效，空白/同值不入账", () => {
  const doc = withNodes([node("node_1", 0, 0)], [group("g1", "组 1", ["node_1"])]);

  const renamed = renameNodeGroup(doc, "g1", "  分镜 A  ");
  assert.equal(renamed.groups![0].title, "分镜 A");
  assert.equal(renameNodeGroup(doc, "g1", "   "), doc);
  assert.equal(renameNodeGroup(doc, "g1", "组 1"), doc);
  assert.equal(renameNodeGroup(doc, "g_ghost", "x"), doc);
});

test("deriveStoryboardOrder：按 x 排序，同列再按 y 排序", () => {
  const nodes = [
    node("node_late", 500, 0),
    node("node_same_x_low", 200, 300),
    node("node_same_x_high", 200, 100),
    node("node_first", 0, 50),
  ];
  assert.deepEqual(deriveStoryboardOrder(nodes), ["node_first", "node_same_x_high", "node_same_x_low", "node_late"]);
});
