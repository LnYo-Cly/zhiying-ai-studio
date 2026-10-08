/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { describe, expect, test } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "./workflow-model";
import { alignedSelectionPositions, applySelectionAlign, emitSelectionAlign, attachSelectionAlignListener, SELECTION_ARRANGE_GAP } from "./selection-align";

// 坐标断言基准：直接造盒（不依赖模板默认尺寸）。
function node(id: string, box: { x: number; y: number; width: number; height: number }): WorkflowNode {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "text", { x: box.x, y: box.y }).workflow;
  return { ...workflow.nodes[0]!, id: id as WorkflowNodeId, box };
}

function workflowWith(nodes: WorkflowNode[]): WorkflowDocument {
  return { ...createEmptyWorkflow(), nodes };
}

const A = node("node_a", { x: 100, y: 100, width: 200, height: 100 });
const B = node("node_b", { x: 500, y: 300, width: 100, height: 50 });
const C = node("node_c", { x: 300, y: 40, width: 150, height: 80 });

describe("alignedSelectionPositions — 对齐（选区包围盒基准）", () => {
  const nodes = [A, B, C]; // left=100 top=40 right=600 bottom=350 centerX=350 centerY=195

  test("左对齐：全部 x = 选区最左 100", () => {
    const positions = alignedSelectionPositions(nodes, "left");
    for (const item of nodes) expect(positions.get(item.id)!.x).toBe(100);
    expect(positions.get(B.id)!.y).toBe(300); // 未动 y
  });

  test("右对齐：全部右缘 = 600", () => {
    const positions = alignedSelectionPositions(nodes, "right");
    expect(positions.get(A.id)!.x).toBe(400); // 600-200
    expect(positions.get(B.id)!.x).toBe(500); // 600-100
    expect(positions.get(C.id)!.x).toBe(450); // 600-150
  });

  test("顶对齐：全部 y = 40；底对齐：全部底缘 = 350", () => {
    const top = alignedSelectionPositions(nodes, "top");
    for (const item of nodes) expect(top.get(item.id)!.y).toBe(40);
    const bottom = alignedSelectionPositions(nodes, "bottom");
    expect(bottom.get(A.id)!.y).toBe(250); // 350-100
    expect(bottom.get(B.id)!.y).toBe(300); // 350-50
    expect(bottom.get(C.id)!.y).toBe(270); // 350-80
  });

  test("水平居中 centerX / 垂直居中 centerY：各自中心线 = 选区中心 350 / 195", () => {
    const cx = alignedSelectionPositions(nodes, "centerX");
    expect(cx.get(A.id)!.x).toBe(250); // 350-100
    expect(cx.get(B.id)!.x).toBe(300); // 350-50
    expect(cx.get(C.id)!.x).toBe(275); // 350-75
    const cy = alignedSelectionPositions(nodes, "centerY");
    expect(cy.get(A.id)!.y).toBe(145); // 195-50
    expect(cy.get(B.id)!.y).toBe(170); // 195-25
    expect(cy.get(C.id)!.y).toBe(155); // 195-40
  });
});

describe("alignedSelectionPositions — 等距分布（首尾不动，间隙均分）", () => {
  // 三节点 x 序 C(300) A(100) B(500) → 按 x 排序 A,C,B；包围盒 100..600，Σw=450，gap=(500-450)/2=25
  test("水平等距：按 x 排序依次排，间隙相等", () => {
    const positions = alignedSelectionPositions([A, B, C], "distributeX");
    expect(positions.get(A.id)!.x).toBe(100);
    expect(positions.get(C.id)!.x).toBe(325); // 100+200+25
    expect(positions.get(B.id)!.x).toBe(500); // 325+150+25
    // 首位/末位保持原位（总跨度不变）
  });

  test("垂直等距：按 y 排序依次排（y 序 C,A,B，span 40..350，Σh=230，gap=(310-230)/2=40）", () => {
    const positions = alignedSelectionPositions([A, B, C], "distributeY");
    expect(positions.get(C.id)!.y).toBe(40);
    expect(positions.get(A.id)!.y).toBe(160); // 40+80+40
    expect(positions.get(B.id)!.y).toBe(300); // 160+100+40
  });
});

describe("alignedSelectionPositions — 行列网格（y,x 排序，32px 间距，锚定选区左上）", () => {
  // (y,x) 序：C(40,300) A(100,100) B(300,500)；left=100 top=40
  test("排成一行：y=top，x 依次累加宽度+32", () => {
    const positions = alignedSelectionPositions([A, B, C], "row");
    expect(positions.get(C.id)).toEqual({ x: 100, y: 40 });
    expect(positions.get(A.id)).toEqual({ x: 100 + 150 + 32, y: 40 });
    expect(positions.get(B.id)).toEqual({ x: 100 + 150 + 32 + 200 + 32, y: 40 });
  });

  test("排成一列：x=left，y 依次累加高度+32", () => {
    const positions = alignedSelectionPositions([A, B, C], "column");
    expect(positions.get(C.id)).toEqual({ x: 100, y: 40 });
    expect(positions.get(A.id)).toEqual({ x: 100, y: 40 + 80 + 32 });
    expect(positions.get(B.id)).toEqual({ x: 100, y: 40 + 80 + 32 + 100 + 32 });
  });

  test("网格排列：ceil(sqrt(3))=2 列，单元格 = 最大宽/高+32，行主序从左上填", () => {
    const positions = alignedSelectionPositions([A, B, C], "grid");
    const cellW = 200 + SELECTION_ARRANGE_GAP;
    const cellH = 100 + SELECTION_ARRANGE_GAP;
    expect(positions.get(C.id)).toEqual({ x: 100, y: 40 });
    expect(positions.get(A.id)).toEqual({ x: 100 + cellW, y: 40 });
    expect(positions.get(B.id)).toEqual({ x: 100, y: 40 + cellH });
  });
});

describe("applySelectionAlign — 工作流应用与过滤", () => {
  test("少于 2 个可渲染节点：原样返回（引用相等，不产生撤销点）", () => {
    const solo = workflowWith([A]);
    expect(applySelectionAlign(solo, [A.id], "left")).toBe(solo);
    const pair = workflowWith([A, B]);
    expect(applySelectionAlign(pair, [A.id], "left")).toBe(pair);
  });

  test("隐藏（visible:false）与未选中的节点不参与；折叠容器收纳的子节点天然被挡在渲染集外", () => {
    const hidden = { ...B, visible: false };
    const workflow = workflowWith([A, hidden, C]);
    const next = applySelectionAlign(workflow, [A.id, hidden.id, C.id], "top");
    assert.notEqual(next, workflow);
    const moved = next.nodes.find((item) => item.id === hidden.id)!;
    expect(moved.box.y).toBe(300); // hidden 未动
    expect(next.nodes.find((item) => item.id === A.id)!.box.y).toBe(40);
    expect(next.nodes.find((item) => item.id === C.id)!.box.y).toBe(40);
  });

  test("目标已在位：返回原引用（命令层据此跳过快照）", () => {
    const aligned = [
      node("node_x", { x: 100, y: 100, width: 200, height: 100 }),
      node("node_y", { x: 100, y: 300, width: 100, height: 50 }),
    ];
    const workflow = workflowWith(aligned);
    expect(applySelectionAlign(workflow, aligned.map((item) => item.id), "left")).toBe(workflow);
  });
});

test("SELECTION_ALIGN_EVENT 事件桥：emit → attach 收到 {nodeIds, mode}", () => {
  const received: Array<{ nodeIds: WorkflowNodeId[]; mode: string }> = [];
  const detach = attachSelectionAlignListener((detail) => received.push(detail));
  emitSelectionAlign([A.id, B.id], "grid");
  detach();
  emitSelectionAlign([A.id, B.id], "row");
  assert.equal(received.length, 1);
  assert.deepEqual(received[0], { nodeIds: [A.id, B.id], mode: "grid" });
});
