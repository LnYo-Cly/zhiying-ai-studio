/** Screen-space geometry shared by node-local Composer variants and canvas navigation. */
export const COMPOSER_SCREEN_WIDTH = 660;
// 媒体 Composer 实际 ~285px（192 主体 + quickRow + 底部栏），多估不留裁切。
export const COMPOSER_SCREEN_HEIGHT = 340;
export const COMPOSER_MIN_SCREEN_WIDTH = 320;
export const COMPOSER_VIEWPORT_GUTTER = 16;

export function getComposerScreenWidth(viewportWidth?: number) {
  if (!viewportWidth || viewportWidth <= 0) return COMPOSER_SCREEN_WIDTH;
  return Math.max(
    COMPOSER_MIN_SCREEN_WIDTH,
    Math.min(COMPOSER_SCREEN_WIDTH, viewportWidth - COMPOSER_VIEWPORT_GUTTER * 2),
  );
}

/** 锚点与节点的屏幕间距（世界坐标下除以 zoom）。 */
export const COMPOSER_ANCHOR_GAP_SCREEN = 8;
/** 任务 Composer 估高（header + 输入 + 状态条 + 底栏），仅用于上翻判定。 */
export const TASK_COMPOSER_SCREEN_HEIGHT = 240;

/**
 * Composer 锚点的世界坐标：屏幕空间先对齐节点中心，横向钳进视口 gutter；
 * 下方放不下且上方放得下时翻到节点上方。视口未测量（≤0）退化为节点正下方。
 * 返回点 = 面板中心点（配合 translateX(-50%) scale(1/zoom) 使用）。
 */
export function composerAnchorPoint(args: {
  nodeBox: { x: number; y: number; width: number; height: number };
  pan: { x: number; y: number };
  zoom: number;
  viewportWidth: number;
  viewportHeight: number;
  panelScreenWidth: number;
  panelScreenHeight: number;
}): { x: number; y: number; placement: "below" | "above" } {
  const { nodeBox, pan, viewportWidth, viewportHeight, panelScreenWidth, panelScreenHeight } = args;
  const safeZoom = Math.max(args.zoom, 0.1);
  const gap = COMPOSER_ANCHOR_GAP_SCREEN / safeZoom;
  const fallback = { x: nodeBox.x + nodeBox.width / 2, y: nodeBox.y + nodeBox.height + gap, placement: "below" as const };
  if (viewportWidth <= 0 || viewportHeight <= 0) return fallback;

  const nodeCenterScreenX = pan.x + (nodeBox.x + nodeBox.width / 2) * safeZoom;
  const minCenter = COMPOSER_VIEWPORT_GUTTER + panelScreenWidth / 2;
  const maxCenter = Math.max(minCenter, viewportWidth - COMPOSER_VIEWPORT_GUTTER - panelScreenWidth / 2);
  const clampedCenterScreenX = Math.min(Math.max(nodeCenterScreenX, minCenter), maxCenter);
  const x = (clampedCenterScreenX - pan.x) / safeZoom;

  const nodeBottomScreenY = pan.y + (nodeBox.y + nodeBox.height) * safeZoom;
  const nodeTopScreenY = pan.y + nodeBox.y * safeZoom;
  const fitsBelow = nodeBottomScreenY + COMPOSER_ANCHOR_GAP_SCREEN + panelScreenHeight <= viewportHeight - COMPOSER_VIEWPORT_GUTTER;
  const fitsAbove = nodeTopScreenY - COMPOSER_ANCHOR_GAP_SCREEN - panelScreenHeight >= COMPOSER_VIEWPORT_GUTTER;
  if (fitsBelow) return { x, y: nodeBox.y + nodeBox.height + gap, placement: "below" };
  if (fitsAbove) return { x, y: nodeBox.y - gap - panelScreenHeight / safeZoom, placement: "above" };
  // 上下都放不下（点选不再动相机）：面板顶贴视口边钳位，允许盖住节点。
  const topScreen = Math.min(
    Math.max(nodeBottomScreenY + COMPOSER_ANCHOR_GAP_SCREEN, COMPOSER_VIEWPORT_GUTTER),
    Math.max(COMPOSER_VIEWPORT_GUTTER, viewportHeight - COMPOSER_VIEWPORT_GUTTER - panelScreenHeight),
  );
  return { x, y: (topScreen - pan.y) / safeZoom, placement: "below" };
}
