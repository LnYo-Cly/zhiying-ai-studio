import { isRenderableNode } from "./workflow-graph";
import type { WorkflowBox, WorkflowDocument, WorkflowNodeId, WorkflowPoint } from "./workflow-types";

/**
 * 多选对齐/等距/行列网格（对齐影策 canvas-layout.ts 的 alignCanvasNodes/layoutCanvasNodes）：
 * 纯几何——输入一组节点盒，输出各节点新左上角。对齐与等距都以**选中集合包围盒**为基准；
 * 行列/网格从选区左上角重排，固定 32px 间距；网格列数 = ceil(sqrt(n))，单元格取最大宽/高。
 * 容器折叠态不额外参与：被折叠容器收纳的隐藏子节点不可选，自然不会进调用方的 nodeIds。
 */

export type SelectionAlignMode =
  | "left" | "centerX" | "right"
  | "top" | "centerY" | "bottom"
  | "distributeX" | "distributeY"
  | "row" | "column" | "grid";

export const SELECTION_ARRANGE_GAP = 32;

type AlignableNode = { id: WorkflowNodeId; box: WorkflowBox };

function selectionBox(nodes: readonly AlignableNode[]) {
  const left = Math.min(...nodes.map((node) => node.box.x));
  const top = Math.min(...nodes.map((node) => node.box.y));
  const right = Math.max(...nodes.map((node) => node.box.x + node.box.width));
  const bottom = Math.max(...nodes.map((node) => node.box.y + node.box.height));
  return { left, top, right, bottom, centerX: (left + right) / 2, centerY: (top + bottom) / 2 };
}

function sortByPosition(nodes: readonly AlignableNode[]) {
  return [...nodes].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
}

/** 各模式的目标落点表；少于 2 个节点时为空（调用方不应显示操作入口）。 */
export function alignedSelectionPositions(
  nodes: readonly AlignableNode[],
  mode: SelectionAlignMode,
): Map<WorkflowNodeId, WorkflowPoint> {
  const result = new Map<WorkflowNodeId, WorkflowPoint>();
  if (nodes.length < 2) return result;
  const { left, top, right, bottom, centerX, centerY } = selectionBox(nodes);

  if (mode === "distributeX") {
    const sorted = [...nodes].sort((a, b) => a.box.x - b.box.x);
    const totalWidth = sorted.reduce((sum, node) => sum + node.box.width, 0);
    const gap = (right - left - totalWidth) / Math.max(1, sorted.length - 1);
    let x = left;
    for (const node of sorted) {
      result.set(node.id, { x, y: node.box.y });
      x += node.box.width + gap;
    }
    return result;
  }

  if (mode === "distributeY") {
    const sorted = [...nodes].sort((a, b) => a.box.y - b.box.y);
    const totalHeight = sorted.reduce((sum, node) => sum + node.box.height, 0);
    const gap = (bottom - top - totalHeight) / Math.max(1, sorted.length - 1);
    let y = top;
    for (const node of sorted) {
      result.set(node.id, { x: node.box.x, y });
      y += node.box.height + gap;
    }
    return result;
  }

  if (mode === "row" || mode === "column" || mode === "grid") {
    const sorted = sortByPosition(nodes);
    if (mode === "row") {
      let x = left;
      for (const node of sorted) {
        result.set(node.id, { x, y: top });
        x += node.box.width + SELECTION_ARRANGE_GAP;
      }
      return result;
    }
    if (mode === "column") {
      let y = top;
      for (const node of sorted) {
        result.set(node.id, { x: left, y });
        y += node.box.height + SELECTION_ARRANGE_GAP;
      }
      return result;
    }
    const columns = Math.ceil(Math.sqrt(sorted.length));
    const cellWidth = Math.max(...sorted.map((node) => node.box.width)) + SELECTION_ARRANGE_GAP;
    const cellHeight = Math.max(...sorted.map((node) => node.box.height)) + SELECTION_ARRANGE_GAP;
    sorted.forEach((node, index) => {
      result.set(node.id, { x: left + (index % columns) * cellWidth, y: top + Math.floor(index / columns) * cellHeight });
    });
    return result;
  }

  for (const node of nodes) {
    const x = mode === "left" ? left : mode === "centerX" ? centerX - node.box.width / 2 : mode === "right" ? right - node.box.width : node.box.x;
    const y = mode === "top" ? top : mode === "centerY" ? centerY - node.box.height / 2 : mode === "bottom" ? bottom - node.box.height : node.box.y;
    result.set(node.id, { x, y });
  }
  return result;
}

/**
 * 应用一次多选排布：只对 nodeIds 里可渲染（visible !== false + 白名单 kind）的节点生效，
 * 一次调用返回一个新 workflow——调用方在写入前推一条快照即得「一次点击一条撤销记录」。
 * 无有效成员或没有任何位移时原样返回（引用相等），方便调用方跳过无意义的快照与渲染。
 */
export function applySelectionAlign(
  workflow: WorkflowDocument,
  nodeIds: readonly WorkflowNodeId[],
  mode: SelectionAlignMode,
): WorkflowDocument {
  const idSet = new Set(nodeIds);
  const targets = workflow.nodes.filter((node) => idSet.has(node.id) && isRenderableNode(node));
  if (targets.length < 2) return workflow;
  const positions = alignedSelectionPositions(targets, mode);
  let moved = false;
  const nodes = workflow.nodes.map((node) => {
    const to = positions.get(node.id);
    if (!to || (to.x === node.box.x && to.y === node.box.y)) return node;
    moved = true;
    return { ...node, box: { ...node.box, x: to.x, y: to.y } };
  });
  if (!moved) return workflow;
  return { ...workflow, updatedAt: new Date().toISOString(), nodes };
}

// ---- 事件桥（canvas-pile-actions 同款约定：画布叶 UI 与 workspace 命令层解耦） ----

export const SELECTION_ALIGN_EVENT = "zhiying:canvas-selection-align";

export type SelectionAlignEventDetail = { nodeIds: WorkflowNodeId[]; mode: SelectionAlignMode };

export function emitSelectionAlign(nodeIds: WorkflowNodeId[], mode: SelectionAlignMode) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<SelectionAlignEventDetail>(SELECTION_ALIGN_EVENT, { detail: { nodeIds, mode } }));
}

export function attachSelectionAlignListener(handler: (detail: SelectionAlignEventDetail) => void) {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => handler((event as CustomEvent<SelectionAlignEventDetail>).detail);
  window.addEventListener(SELECTION_ALIGN_EVENT, listener);
  return () => window.removeEventListener(SELECTION_ALIGN_EVENT, listener);
}

