/** @vitest-environment jsdom */

/**
 * 画布工具（canvas-utils）回归。
 *
 * 这个模块此前**没有被任何测试加载过**（覆盖率报告里完全缺席），
 * 而它是拖拽、连线、框选、Composer 锚点直写的公共底座。这里覆盖全部导出：
 * 命中判定、坐标换算、落点计算、曲线生成、框选命中与拖拽期 DOM 直写。
 */

import assert from "node:assert/strict";
import { test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import {
  buildCurve,
  buildPreviewCurve,
  clamp,
  clearComposerAnchorOffsets,
  clearGroupFrameOffsets,
  findNodeCard,
  getPortPoint,
  getSpawnPosition,
  isBlankCanvasEvent,
  isInteractiveElement,
  marqueeHitNodes,
  moveWorkflowNode,
  nodeHasPort,
  resizeWorkflowNode,
  writeComposerAnchorOffset,
  writeGroupFrameOffsets,
  collectRelatedNodeIds,
  nodeHasMediaContent,
  nodeHasTextContent,
  resolveNodeVisualState,
} from "./canvas-utils";

function seed(kinds: Parameters<typeof addWorkflowNode>[1][]): { workflow: WorkflowDocument; nodes: WorkflowNode[] } {
  let workflow = createEmptyWorkflow();
  for (const kind of kinds) workflow = addWorkflowNode(workflow, kind, { x: 100, y: 100 }).workflow;
  return { workflow, nodes: workflow.nodes };
}

// ---------- 命中判定 ----------

test("nodeHasPort 按侧别查能力注册表", () => {
  assert.equal(nodeHasPort("image", "input"), true, "图片应能接输入");
  assert.equal(nodeHasPort("image", "output"), true, "图片应能出输出");
  assert.equal(nodeHasPort("frame", "input"), false, "背板不接输入");
});

test("isInteractiveElement 识别交互元素，普通容器不算", () => {
  const wrap = document.createElement("div");
  const button = document.createElement("button");
  wrap.append(button);
  document.body.append(wrap);
  assert.equal(isInteractiveElement(button), true);
  assert.equal(isInteractiveElement(wrap), false);
  assert.equal(isInteractiveElement(window), false, "非 HTMLElement 不算");
  wrap.remove();
});

test("isBlankCanvasEvent 排除节点卡/菜单/输入，纯画布才算空白", () => {
  const card = document.createElement("div");
  card.setAttribute("data-node-card", "");
  const inner = document.createElement("span");
  card.append(inner);
  document.body.append(card);
  const menu = document.createElement("div");
  menu.setAttribute("data-menu", "");
  document.body.append(menu);

  assert.equal(isBlankCanvasEvent({ target: inner } as unknown as React.MouseEvent<HTMLElement>), false, "节点卡内不算空白");
  assert.equal(isBlankCanvasEvent({ target: menu } as unknown as React.MouseEvent<HTMLElement>), false, "菜单内不算空白");
  const viewport = document.createElement("div");
  document.body.append(viewport);
  assert.equal(isBlankCanvasEvent({ target: viewport } as unknown as React.MouseEvent<HTMLElement>), true);
  card.remove();
  menu.remove();
  viewport.remove();
});

test("clamp 夹在上下界之间", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
});

// ---------- 节点几何 ----------

test("moveWorkflowNode 只动目标节点并刷新 updatedAt", () => {
  const { workflow, nodes } = seed(["text", "image"]);
  const target = nodes[0]!;
  const next = moveWorkflowNode(workflow, target.id, { x: 500, y: 300 });
  const moved = next.nodes.find((node) => node.id === target.id)!;
  assert.deepEqual([moved.box.x, moved.box.y], [500, 300]);
  assert.equal(moved.box.width, target.box.width, "尺寸不应被改");
  assert.deepEqual(next.nodes.find((node) => node.id === nodes[1]!.id)!.box, nodes[1]!.box, "其它节点不应被改");
  assert.notEqual(next, workflow, "应返回新文档对象");
  assert.equal(typeof next.updatedAt, "string");
});

test("resizeWorkflowNode 只改尺寸不改位置", () => {
  const { workflow, nodes } = seed(["text"]);
  const target = nodes[0]!;
  const next = resizeWorkflowNode(workflow, target.id, { width: 640, height: 480 });
  const resized = next.nodes[0]!;
  assert.deepEqual([resized.box.width, resized.box.height], [640, 480]);
  assert.deepEqual([resized.box.x, resized.box.y], [target.box.x, target.box.y]);
});

test("getPortPoint：输出在右中、输入在左中", () => {
  const node = { box: { x: 100, y: 200, width: 300, height: 120 } } as WorkflowNode;
  assert.deepEqual(getPortPoint(node, "output"), { x: 400, y: 260 });
  assert.deepEqual(getPortPoint(node, "input"), { x: 100, y: 260 });
});

test("getSpawnPosition：有锚点时落在锚点右侧，无锚点走默认位", () => {
  const { workflow, nodes } = seed(["text"]);
  const anchor = nodes[0]!;
  const beside = getSpawnPosition("image", anchor, workflow);
  assert.equal(beside.x, Math.round(anchor.box.x + anchor.box.width + 120));
  assert.equal(beside.y, anchor.box.y + 24);

  const noAnchor = getSpawnPosition("text", undefined, workflow);
  assert.deepEqual(noAnchor, { x: 80, y: 320 }, "文本应回退到默认落点");
});

test("getSpawnPosition：显式 origin 优先于锚点布局", () => {
  const { workflow, nodes } = seed(["text"]);
  const at = getSpawnPosition("image", nodes[0]!, workflow, { x: 33.4, y: 66.6 });
  assert.deepEqual(at, { x: 33, y: 67 }, "应按 origin 取整落点");
});

// ---------- 曲线 ----------

test("buildCurve 固定端向外推，距离受限", () => {
  const near = buildCurve({ x: 0, y: 0 }, { x: 10, y: 0 });
  assert.match(near, /^M 0 0 C 110 0, -100 0, 10 0$/, `实际 ${near}`);
  const far = buildCurve({ x: 0, y: 0 }, { x: 2000, y: 0 });
  assert.match(far, /C 240 0, 1760 0, 2000 0/, "曲率应封顶 240");
});

test("buildPreviewCurve：出端口以端口为起点，入端口交换端点", () => {
  const port = { x: 100, y: 50 };
  const point = { x: 400, y: 50 };
  assert.equal(buildPreviewCurve(port, point, "output"), buildCurve(port, point));
  assert.equal(buildPreviewCurve(port, point, "input"), buildCurve(point, port));
});

// ---------- 框选 ----------

test("marqueeHitNodes 与选框相交即命中，含被包含与反向拖拽", () => {
  const nodes = [
    { id: "a", box: { x: 0, y: 0, width: 100, height: 100 } },
    { id: "b", box: { x: 200, y: 200, width: 100, height: 100 } },
    { id: "c", box: { x: 400, y: 400, width: 100, height: 100 } },
  ];
  assert.deepEqual(marqueeHitNodes(nodes, { x: -10, y: -10, width: 120, height: 120 }), ["a"], "部分相交应命中");
  assert.deepEqual(marqueeHitNodes(nodes, { x: 50, y: 50, width: 300, height: 300 }), ["a", "b"], "跨越 a/b 但不到 c");
  // 反向拖拽（宽高为负）等价于正向
  assert.deepEqual(marqueeHitNodes(nodes, { x: 220, y: 220, width: -300, height: -300 }), ["a", "b"]);
  assert.deepEqual(marqueeHitNodes(nodes, { x: 1000, y: 1000, width: 10, height: 10 }), []);
});

// ---------- 拖拽期 DOM 直写 ----------

function anchorEl(nodeId: string) {
  const el = document.createElement("div");
  el.setAttribute("data-composer-anchor", "");
  el.dataset.anchorNodeId = nodeId;
  document.body.append(el);
  return el;
}

test("writeComposerAnchorOffset 只给被拖节点写 transform，其它清空", () => {
  const moved = anchorEl("node_a");
  const idle = anchorEl("node_b");
  writeComposerAnchorOffset(document.body, new Set(["node_a" as WorkflowNodeId]), { x: 12, y: 34 });
  assert.equal(moved.style.transform, "translate3d(12px, 34px, 0)");
  assert.equal(idle.style.transform, "");
  moved.remove();
  idle.remove();
});

test("clearComposerAnchorOffsets 清掉全部锚点 transform", () => {
  const el = anchorEl("node_a");
  el.style.transform = "translate3d(1px, 2px, 0)";
  clearComposerAnchorOffsets(document.body);
  assert.equal(el.style.transform, "");
  el.remove();
});

function groupEl(groupId: string) {
  const el = document.createElement("div");
  el.setAttribute("data-node-group", "");
  el.dataset.nodeGroup = groupId;
  document.body.append(el);
  return el;
}

test("writeGroupFrameOffsets：全员被拖的组跟随，其余组清残留", () => {
  const full = groupEl("g_full");
  const partial = groupEl("g_partial");
  partial.style.transform = "translate3d(9px, 9px, 0)";
  const groups = [
    { id: "g_full", title: "全拖", nodeIds: ["node_a", "node_b"], collapsed: false },
    { id: "g_partial", title: "半拖", nodeIds: ["node_a", "node_c"], collapsed: false },
  ] as never;
  writeGroupFrameOffsets(document.body, groups, new Set(["node_a", "node_b"]) as Set<WorkflowNodeId>, { x: 5, y: 6 });
  assert.equal(full.style.transform, "translate3d(5px, 6px, 0)", "全员被拖应跟随");
  assert.equal(partial.style.transform, "", "非全员被拖应清掉残留");
  full.remove();
  partial.remove();
});

test("writeGroupFrameOffsets 无分组时直接返回", () => {
  const el = groupEl("g");
  el.style.transform = "translate3d(1px, 1px, 0)";
  writeGroupFrameOffsets(document.body, [], new Set(), { x: 1, y: 1 });
  assert.equal(el.style.transform, "translate3d(1px, 1px, 0)", "无分组不应改动 DOM");
  el.remove();
});

test("clearGroupFrameOffsets 清掉组框 transform", () => {
  const el = groupEl("g");
  el.style.transform = "translate3d(3px, 3px, 0)";
  clearGroupFrameOffsets(document.body);
  assert.equal(el.style.transform, "");
  el.remove();
});

test("findNodeCard 按 data-node-id 在 scope 内查找", () => {
  const scope = document.createElement("div");
  const card = document.createElement("div");
  card.setAttribute("data-node-card", "");
  card.dataset.nodeId = "node_x";
  scope.append(card);
  document.body.append(scope);
  assert.equal(findNodeCard(scope, "node_x" as WorkflowNodeId), card);
  assert.equal(findNodeCard(scope, "node_missing" as WorkflowNodeId), undefined);
  scope.remove();
});

// ---------- 视觉态映射（对齐影策） ----------

test("resolveNodeVisualState 优先级 focus > target > selected > related > idle", () => {
  const base = { focus: false, target: false, selected: false, related: false };
  assert.equal(resolveNodeVisualState(base), "idle");
  assert.equal(resolveNodeVisualState({ ...base, related: true }), "related");
  assert.equal(resolveNodeVisualState({ ...base, selected: true, related: true }), "selected");
  assert.equal(resolveNodeVisualState({ ...base, target: true, selected: true }), "target");
  assert.equal(resolveNodeVisualState({ focus: true, target: true, selected: true, related: true }), "focus");
});

test("collectRelatedNodeIds 取选中节点的上下游邻居并排除选中自身", () => {
  const aid = (s: string) => s as WorkflowNodeId;
  const edges = [
    { source: { nodeId: aid("a") }, target: { nodeId: aid("b") } },
    { source: { nodeId: aid("b") }, target: { nodeId: aid("c") } },
    { source: { nodeId: aid("x") }, target: { nodeId: aid("y") } },
  ];
  assert.deepEqual([...collectRelatedNodeIds(edges, new Set([aid("b")]))].sort(), ["a", "c"]);
  assert.deepEqual([...collectRelatedNodeIds(edges, new Set([aid("a"), aid("b")]))].sort(), ["c"]);
  assert.deepEqual([...collectRelatedNodeIds(edges, new Set<WorkflowNodeId>())], []);
});

test("nodeHasMediaContent 按 kind 查内容或预览首帧", () => {
  const { nodes } = seed(["image", "video", "text"]);
  const [image, video, text] = nodes as [WorkflowNode, WorkflowNode, WorkflowNode];
  assert.equal(nodeHasMediaContent(image), false, "空图片节点无内容");
  assert.equal(nodeHasMediaContent(video), false);
  assert.equal(nodeHasTextContent(text), false, "空文本节点无内容");
  assert.equal(
    nodeHasMediaContent({ ...image, content: { kind: "image", url: "https://x/y.png" } } as WorkflowNode),
    true,
  );
  assert.equal(
    nodeHasMediaContent({ ...video, preview: { kind: "video", assets: ["https://x/z.mp4"] } } as WorkflowNode),
    true,
  );
  assert.equal(
    nodeHasTextContent({ ...text, content: { kind: "text", body: "hello" } } as WorkflowNode),
    true,
  );
});

void vi;
