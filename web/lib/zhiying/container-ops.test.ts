/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { describe, expect, test } from "vitest";

import {
  addWorkflowNode,
  buildEdge,
  createEmptyWorkflow,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "./workflow-model";
import {
  attachContainerOpListener,
  CONTAINER_COLLAPSED_SIZE,
  CONTAINER_OP_EVENT,
  containerChildIds,
  containerDescendantIds,
  emitContainerOp,
  expandWithContainerDescendants,
  isContainerCollapsed,
  isContainerNode,
  reconcileContainerState,
  setContainerCollapsed,
  duplicateNodesWithContainers,
} from "./container-ops";

// 造确定性几何：模板默认盒 + 避让偏移都不稳定，建后覆盖 box。
function makeNode(id: string, kind: "text" | "frame", box: { x: number; y: number; width: number; height: number }): WorkflowNode {
  const workflow = addWorkflowNode(createEmptyWorkflow(), kind, { x: box.x, y: box.y }).workflow;
  return { ...workflow.nodes[0]!, id: id as WorkflowNodeId, box };
}

function workflowWith(nodes: WorkflowNode[]): WorkflowDocument {
  return { ...createEmptyWorkflow(), nodes };
}

function move(node: WorkflowNode, x: number, y: number): WorkflowNode {
  return { ...node, box: { ...node.box, x, y } };
}

const frame = () => makeNode("node_frame", "frame", { x: 0, y: 0, width: 400, height: 300 });
const childA = () => ({ ...makeNode("node_a", "text", { x: 40, y: 40, width: 120, height: 60 }), config: { containerId: "node_frame" } });
const childB = () => ({ ...makeNode("node_b", "text", { x: 200, y: 160, width: 120, height: 60 }), config: { containerId: "node_frame" } });
const outside = () => makeNode("node_out", "text", { x: 900, y: 900, width: 120, height: 60 });

describe("reconcileContainerState — 拖入归属 / 拖出解除（落点中心命中）", () => {
  test("节点中心落入容器 → config.containerId 写入；未动节点不评估", () => {
    const prev = workflowWith([frame(), outside()]);
    const landed = move(outside(), 100, 100); // 中心 (160,130) ∈ frame(0,0,400,300)
    const next = reconcileContainerState(prev, workflowWith([frame(), landed]));
    const moved = next.nodes.find((node) => node.id === "node_out")!;
    expect(moved.config.containerId).toBe("node_frame");
    // 容器未动 → 不评估自身归属
    expect(next.nodes.find((node) => node.id === "node_frame")!.config.containerId).toBeUndefined();
  });

  test("拖出容器 → containerId 解除", () => {
    const prev = workflowWith([frame(), childA()]);
    const moved = move(childA(), 900, 900);
    const next = reconcileContainerState(prev, workflowWith([frame(), moved]));
    expect(next.nodes.find((node) => node.id === "node_a")!.config.containerId).toBeUndefined();
  });

  test("重叠容器取渲染序最上（数组靠后赢）", () => {
    const topFrame = makeNode("node_frame_top", "frame", { x: 50, y: 50, width: 300, height: 200 });
    const prev = workflowWith([frame(), topFrame, outside()]);
    const landed = move(outside(), 120, 120); // 中心落在两容器重叠区
    const next = reconcileContainerState(prev, workflowWith([frame(), topFrame, landed]));
    expect(next.nodes.find((node) => node.id === "node_out")!.config.containerId).toBe("node_frame_top");
  });

  test("容器不能收纳自己：容器落进自身盒 → 不归属", () => {
    const prev = workflowWith([frame()]);
    const shifted = move(frame(), 20, 20); // 中心仍在（移动后的）自身盒内
    const next = reconcileContainerState(prev, workflowWith([shifted]));
    expect(next.nodes.find((node) => node.id === "node_frame")!.config.containerId).toBeUndefined();
  });
});

describe("reconcileContainerState — 容器位移随动与子节点并集外扩", () => {
  test("容器单拖：未随动子节点按同一 delta 平移（含嵌套后代）", () => {
    const prev = workflowWith([frame(), childA(), childB()]);
    const moved = move(frame(), 100, 50);
    const next = reconcileContainerState(prev, workflowWith([frame(), childA(), childB()].map((node) => node.id === "node_frame" ? moved : node)));
    expect(next.nodes.find((node) => node.id === "node_a")!.box.x).toBe(140);
    expect(next.nodes.find((node) => node.id === "node_a")!.box.y).toBe(90);
    expect(next.nodes.find((node) => node.id === "node_b")!.box.x).toBe(300);
    expect(next.nodes.find((node) => node.id === "node_b")!.box.y).toBe(210);
  });

  test("已随动的子节点不二次平移（多拖集同时含容器与子节点）", () => {
    const prev = workflowWith([frame(), childA()]);
    const next = reconcileContainerState(prev, workflowWith([move(frame(), 60, 30), move(childA(), 100, 70)]));
    expect(next.nodes.find((node) => node.id === "node_a")!.box.x).toBe(100);
    expect(next.nodes.find((node) => node.id === "node_a")!.box.y).toBe(70);
  });

  test("子节点伸出容器边缘 → 容器盒外扩收纳（只长不缩）", () => {
    const overhang = { ...childA(), box: { x: 340, y: 40, width: 120, height: 60 } }; // 成员右缘 460 > 容器右缘 400
    const base = workflowWith([frame(), overhang]);
    const next = reconcileContainerState(base, { ...base });
    // 并集右缘 460 + 16 内衬 → 容器右缘 476（左缘不动）
    const grown = next.nodes.find((node) => node.id === "node_frame")!;
    expect(grown.box.x).toBe(0);
    expect(grown.box.width).toBe(476);
  });
});

describe("setContainerCollapsed — 折叠保留展开尺寸 / 展开恢复", () => {
  test("折叠：容器收为固定卡、展开尺寸入 config、可见后代隐藏并打标", () => {
    const prev = workflowWith([frame(), childA(), childB(), outside()]);
    const next = setContainerCollapsed(prev, "node_frame", true);
    const folded = next.nodes.find((node) => node.id === "node_frame")!;
    expect(folded.box.width).toBe(CONTAINER_COLLAPSED_SIZE.width);
    expect(folded.box.height).toBe(CONTAINER_COLLAPSED_SIZE.height);
    expect(folded.config.expandedWidth).toBe(400);
    expect(folded.config.expandedHeight).toBe(300);
    expect(isContainerCollapsed(folded)).toBe(true);
    for (const id of ["node_a", "node_b"]) {
      const child = next.nodes.find((node) => node.id === id)!;
      expect(child.visible).toBe(false);
      expect(child.config.hiddenByContainer).toBe("node_frame");
    }
    // 容器外节点不受影响
    expect(next.nodes.find((node) => node.id === "node_out")!.visible).not.toBe(false);
  });

  test("展开：恢复保存尺寸、解除本容器标记的隐藏", () => {
    const folded = setContainerCollapsed(workflowWith([frame(), childA(), childB()]), "node_frame", true);
    const expanded = setContainerCollapsed(folded, "node_frame", false);
    const frameNode = expanded.nodes.find((node) => node.id === "node_frame")!;
    expect(frameNode.box.width).toBe(400);
    expect(frameNode.box.height).toBe(300);
    expect(frameNode.config.collapsed).toBeUndefined();
    for (const id of ["node_a", "node_b"]) {
      const child = expanded.nodes.find((node) => node.id === id)!;
      expect(child.visible).toBe(true);
      expect(child.config.hiddenByContainer).toBeUndefined();
    }
  });

  test("嵌套折叠各记各的：外层展开不释放内层隐藏的子节点", () => {
    const inner = { ...makeNode("node_inner", "frame", { x: 40, y: 40, width: 200, height: 150 }), config: { containerId: "node_frame" } };
    const innerChild = { ...makeNode("node_in", "text", { x: 60, y: 60, width: 80, height: 40 }), config: { containerId: "node_inner" } };
    const base = workflowWith([frame(), inner, innerChild]);
    const foldedInner = setContainerCollapsed(base, "node_inner", true); // inner 折叠 → innerChild hidden(marker=inner)
    const foldedOuter = setContainerCollapsed(foldedInner, "node_frame", true); // 外层折叠 → inner 隐藏(marker=frame)，innerChild 已有标记不动
    const expandedOuter = setContainerCollapsed(foldedOuter, "node_frame", false);
    const innerNode = expandedOuter.nodes.find((node) => node.id === "node_inner")!;
    const grandChild = expandedOuter.nodes.find((node) => node.id === "node_in")!;
    expect(innerNode.visible).toBe(true); // 外层标记解开
    expect(grandChild.visible).toBe(false); // 内层仍折叠 → 保持隐藏
    expect(grandChild.config.hiddenByContainer).toBe("node_inner");
  });

  test("节点落到折叠容器上 → 归属并立即隐藏", () => {
    const folded = setContainerCollapsed(workflowWith([frame(), childA()]), "node_frame", true);
    const prev = { ...folded, nodes: [...folded.nodes, outside()] };
    const landed = move(outside(), 60, 60); // 折叠卡盒 (0,0,260,140) 内
    const next = reconcileContainerState(prev, workflowWith([...folded.nodes, landed]));
    const dropped = next.nodes.find((node) => node.id === "node_out")!;
    expect(dropped.config.containerId).toBe("node_frame");
    expect(dropped.visible).toBe(false);
    expect(dropped.config.hiddenByContainer).toBe("node_frame");
  });
});

describe("reconcileContainerState — 失效引用清理", () => {
  test("容器被删：containerId 清理 + 容器隐藏的子节点恢复可见", () => {
    const folded = setContainerCollapsed(workflowWith([frame(), childA(), childB()]), "node_frame", true);
    const withoutFrame = workflowWith(folded.nodes.filter((node) => node.id !== "node_frame"));
    const next = reconcileContainerState(folded, withoutFrame);
    for (const id of ["node_a", "node_b"]) {
      const child = next.nodes.find((node) => node.id === id)!;
      expect(child.config.containerId).toBeUndefined();
      expect(child.config.hiddenByContainer).toBeUndefined();
      expect(child.visible).toBe(true);
    }
  });

  test("幂等：对账产物再次过账返回原引用", () => {
    const prev = workflowWith([frame(), outside()]);
    const first = reconcileContainerState(prev, workflowWith([frame(), move(outside(), 100, 100)]));
    expect(reconcileContainerState(prev, first)).toBe(first);
  });
});

describe("expandWithContainerDescendants", () => {
  test("容器入集合自动带全部后代；普通集合原样", () => {
    const nodes = [frame(), childA(), childB(), outside()];
    expect(expandWithContainerDescendants(nodes, ["node_frame"])).toEqual(["node_frame", "node_a", "node_b"]);
    expect(expandWithContainerDescendants(nodes, ["node_out"])).toEqual(["node_out"]);
    expect(expandWithContainerDescendants(nodes, ["node_a", "node_frame"])).toEqual(["node_a", "node_frame", "node_b"]);
  });
});

describe("duplicateNodesWithContainers — 复制连内容", () => {
  test("容器 + 子节点 + 内部边：新 id 无冲突、克隆子指向克隆容器、内部边重接", () => {
    const nodes = [frame(), childA(), childB(), outside()];
    const edges = [
      buildEdge("node_a" as WorkflowNodeId, "node_b" as WorkflowNodeId, "reference", "参考", "a→b"),
      buildEdge("node_out" as WorkflowNodeId, "node_a" as WorkflowNodeId, "reference", "跨界", "out→a"),
    ];
    const base = { ...workflowWith(nodes), edges };
    const { workflow: next, createdIds } = duplicateNodesWithContainers(base, ["node_frame"], (node) => ({ x: node.box.x + 120, y: node.box.y + 48 }));
    // 3 个克隆：容器 + 两子（child count 断言）
    expect(createdIds.length).toBe(3);
    const originalIds = new Set(base.nodes.map((node) => node.id));
    for (const id of createdIds) expect(originalIds.has(id)).toBe(false);
    expect(next.nodes.length).toBe(base.nodes.length + 3);
    // 克隆子 containerId 指向克隆容器而非原容器
    const clonedFrameId = createdIds[0]!;
    const cloneChildren = next.nodes.filter((node) => node.config.containerId === clonedFrameId);
    expect(cloneChildren.length).toBe(2);
    // base 有 2 条边（内部 a→b + 跨界 out→a）：只克隆内部边，故总数为 3。
    expect(next.edges.length).toBe(3);
    const cloneChildIds = cloneChildren.map((node) => node.id);
    const clonedEdge = next.edges.find((edge) => !base.edges.some((item) => item.id === edge.id))!;
    expect(cloneChildIds).toContain(clonedEdge.source.nodeId);
    expect(cloneChildIds).toContain(clonedEdge.target.nodeId);
  });

  test("折叠容器复制：隐藏子节点一并克隆，标记指向克隆容器", () => {
    const folded = setContainerCollapsed(workflowWith([frame(), childA(), childB()]), "node_frame", true);
    const { workflow: next, createdIds } = duplicateNodesWithContainers(folded, ["node_frame"], (node) => ({ x: node.box.x + 120, y: node.box.y + 48 }));
    expect(createdIds.length).toBe(3);
    const cloneChildren = next.nodes.filter((node) => node.config.containerId === createdIds[0]);
    expect(cloneChildren.length).toBe(2);
    for (const child of cloneChildren) expect(child.config.hiddenByContainer).toBe(createdIds[0]);
  });

  test("无容器集合：与 duplicateWorkflowNodes 一致（不复制边）", () => {
    const nodes = [childA(), childB()];
    const base = workflowWith(nodes);
    const { workflow: next, createdIds } = duplicateNodesWithContainers(base, ["node_a", "node_b"], (node) => ({ x: node.box.x + 10, y: node.box.y + 10 }));
    expect(createdIds.length).toBe(2);
    expect(next.edges.length).toBe(0);
  });
});

describe("K11 文件夹折叠状态持久化", () => {
  const folderFrame = (): WorkflowNode => ({
    ...frame(),
    content: { kind: "frame", data: { folder: true } },
  });

  test("文件夹折叠/展开写 content.data.folderCollapsed，而非 config.collapsed", () => {
    const prev = workflowWith([folderFrame(), childA()]);
    const folded = setContainerCollapsed(prev, "node_frame", true);
    const foldedFrame = folded.nodes.find((node) => node.id === "node_frame")!;
    expect(foldedFrame.content?.kind).toBe("frame");
    expect((foldedFrame.content as { data?: Record<string, unknown> }).data?.folderCollapsed).toBe(true);
    expect(foldedFrame.config.collapsed).toBeUndefined();
    expect(isContainerCollapsed(foldedFrame)).toBe(true);

    const expanded = setContainerCollapsed(folded, "node_frame", false);
    const expandedFrame = expanded.nodes.find((node) => node.id === "node_frame")!;
    expect((expandedFrame.content as { data?: Record<string, unknown> }).data?.folderCollapsed).toBe(false);
    expect(expandedFrame.config.collapsed).toBeUndefined();
    expect(isContainerCollapsed(expandedFrame)).toBe(false);
    expect(expanded.nodes.find((node) => node.id === "node_a")!.visible).toBe(true);
  });
});

test("CONTAINER_OP_EVENT 事件桥：emit → attach 收到 detail", () => {
  const received: Array<{ action: string; nodeIds: string[] }> = [];
  const detach = attachContainerOpListener((detail) => received.push(detail));
  window.dispatchEvent(new CustomEvent(CONTAINER_OP_EVENT, { detail: { action: "collapse", nodeIds: ["node_frame"] } }));
  emitContainerOp({ action: "expand", nodeIds: ["node_frame"] });
  detach();
  assert.equal(received.length, 2);
  assert.deepEqual(received[1], { action: "expand", nodeIds: ["node_frame"] });
});

test("containerChildIds / containerDescendantIds 基础查询", () => {
  const nodes = [frame(), childA(), childB(), outside()];
  assert.deepEqual(containerChildIds(nodes, "node_frame"), ["node_a", "node_b"]);
  assert.deepEqual(containerDescendantIds(nodes, "node_frame"), ["node_a", "node_b"]);
  expect(isContainerNode(nodes[0]!)).toBe(true);
});
