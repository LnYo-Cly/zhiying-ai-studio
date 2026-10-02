import { isRenderableNode, type WorkflowNode, type WorkflowNodeId } from "./workflow-model";

/**
 * 画布吸附服务（W0）：三类吸附点收敛为轴向上的候选线集合——
 * - 节点边界：左/右、上/下
 * - 节点中心：中 x、中 y（对齐辅助线的常规吸附目标）
 * - 端口：位于 (边界 x, 中 y)，已被「边界+中心」两条线覆盖，不重复入列
 * 候选集在拖拽会话开始时一次性快照（拖拽期间文档不变），每帧 O(own×candidates)
 * 线性取最近者——千节点下约 9k 次比较/轴，远低于一帧预算，不做索引。
 */

/** 屏幕空间基准吸附距离（px）：Figma/LibTV 惯例 8px 左右。 */
export const SNAP_THRESHOLD_BASE_PX = 8;

/** 吸附阈值（世界坐标）：屏幕手感恒定 → 世界阈值随 zoom 收缩，保底 4（Kimu useSnapPoints 同款）。 */
export function snapThreshold(zoom: number, base = SNAP_THRESHOLD_BASE_PX) {
  return Math.max(4, base / Math.max(zoom, 1e-3));
}

export type SnapLines = { x: number[]; y: number[] };
export const EMPTY_SNAP_LINES: SnapLines = { x: [], y: [] };

/** 收集吸附候选线：所有非被拖的可渲染节点贡献 边+中心 三条线/轴。 */
export function buildSnapLines(nodes: readonly WorkflowNode[], excludeIds: ReadonlySet<WorkflowNodeId>): SnapLines {
  const x: number[] = [];
  const y: number[] = [];
  for (const node of nodes) {
    if (excludeIds.has(node.id) || !isRenderableNode(node)) continue;
    const { x: nx, y: ny, width, height } = node.box;
    x.push(nx, nx + width / 2, nx + width);
    y.push(ny, ny + height / 2, ny + height);
  }
  return { x, y };
}

/** 命中的吸附线（世界坐标）：guide 渲染与提交判定共用。 */
export type SnapGuides = { x?: number; y?: number };
export type BoxSnapResult = { x: number; y: number; guides: SnapGuides };

/** 单轴最近吸附：被拖对象的自有对齐线（边+中心）与候选线逐一比对，取 |delta| 最小者。 */
function snapAxis(ownLines: readonly number[], candidates: readonly number[], threshold: number) {
  let best: { delta: number; line: number } | null = null;
  for (const own of ownLines) {
    for (const target of candidates) {
      const delta = target - own;
      if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) {
        best = { delta, line: target };
      }
    }
  }
  return best;
}

/** 对一个被拖盒子（世界坐标 top-left + 尺寸）做双轴吸附。
 *  返回按吸附修正后的 top-left；某轴无命中时该轴原样返回且 guides 对应键缺席，
 *  调用方对未命中轴自行回退（如网格取整）。 */
export function resolveBoxSnap(box: { x: number; y: number; width: number; height: number }, lines: SnapLines, threshold: number): BoxSnapResult {
  const sx = snapAxis([box.x, box.x + box.width / 2, box.x + box.width], lines.x, threshold);
  const sy = snapAxis([box.y, box.y + box.height / 2, box.y + box.height], lines.y, threshold);
  return {
    x: sx ? box.x + sx.delta : box.x,
    y: sy ? box.y + sy.delta : box.y,
    guides: { x: sx?.line, y: sy?.line },
  };
}

/** 拖拽帧 DOM 直写：把命中的吸附线渲染成跨越可视世界的 1px 参考线。
 *  线元素在 data-canvas-root 内（世界坐标，随 zoom 缩放），厚度经 --canvas-inv-zoom 反缩放保持 1 屏幕像素；
 *  位置/长度由本函数写，粗细由调用处样式承载。 */
export function writeSnapGuides(scope: ParentNode, guides: SnapGuides, span: { left: number; top: number; right: number; bottom: number } | null) {
  const root = scope.querySelector?.<HTMLElement>("[data-canvas-snap-guides]");
  if (!root) return;
  const xLine = root.querySelector<HTMLElement>("[data-snap-guide-x]");
  const yLine = root.querySelector<HTMLElement>("[data-snap-guide-y]");
  const top = span?.top ?? -40000;
  const left = span?.left ?? -40000;
  const height = span ? span.bottom - span.top : 80000;
  const width = span ? span.right - span.left : 80000;
  if (xLine) {
    if (guides.x === undefined) xLine.hidden = true;
    else { xLine.hidden = false; xLine.style.left = `${guides.x}px`; xLine.style.top = `${top}px`; xLine.style.height = `${height}px`; }
  }
  if (yLine) {
    if (guides.y === undefined) yLine.hidden = true;
    else { yLine.hidden = false; yLine.style.top = `${guides.y}px`; yLine.style.left = `${left}px`; yLine.style.width = `${width}px`; }
  }
}

/** 拖拽提交/取消时隐藏参考线（React 不认识拖拽期的 hidden 直写，须手动复位）。 */
export function clearSnapGuides(scope: ParentNode) {
  writeSnapGuides(scope, {}, null);
}
