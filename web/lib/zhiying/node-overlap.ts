/**
 * 媒体节点首次定尺的避让几何：新包围盒左上锚定后，逐节点检查是否与它
 * 相交且水平重叠；相交的节点作为整体统一下移——位移量取其中最靠上节点
 * 完全让出包围盒下缘所需的距离 + 24px 间距，组内相对布局保持不变。
 * 只跑一轮、不做递归传播——被推移的节点若再压到更下方未相交节点，不在本次处理。
 */

export interface CanvasRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const OVERLAP_GAP = 24;

/** 返回需要下移的节点 id → 统一位移量。水平重叠且垂直相交才避让。 */
export function computeOverlapShifts(
  newBox: CanvasRect,
  nodes: readonly { id: string; box: CanvasRect }[],
  excludeId?: string,
): Map<string, number> {
  const right = newBox.x + newBox.width;
  const bottom = newBox.y + newBox.height;
  const hit: { id: string; top: number }[] = [];
  for (const node of nodes) {
    if (node.id === excludeId) continue;
    const overlapX = Math.min(right, node.box.x + node.box.width) - Math.max(newBox.x, node.box.x);
    const nodeBottom = node.box.y + node.box.height;
    if (overlapX <= 0 || nodeBottom <= newBox.y || node.box.y >= bottom) continue;
    hit.push({ id: node.id, top: node.box.y });
  }
  const shifts = new Map<string, number>();
  if (!hit.length) return shifts;
  const minTop = Math.min(...hit.map((item) => item.top));
  const dy = bottom - minTop + OVERLAP_GAP;
  for (const item of hit) shifts.set(item.id, dy);
  return shifts;
}
