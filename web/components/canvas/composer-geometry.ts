/** 节点 Composer 的屏幕宽度：弹窗壳与两个 Composer 变体共用同一宽度。 */
export const COMPOSER_SCREEN_WIDTH = 660;

/** Composer 与节点卡片之间的屏幕间隙（对齐影策节点下展开的呼吸感）。 */
export const COMPOSER_ANCHOR_GAP = 12;

/** 挂载首帧、尚未量到真实高度时的翻转预估高度（贴近图片 composer 实测 ~330，避免首帧误翻）。 */
export const COMPOSER_ESTIMATED_HEIGHT = 350;

export type ComposerAnchorBox = { x: number; y: number; width: number; height: number };
export type ComposerViewport = { width: number; height: number };

/**
 * 节点下展开锚点（对齐影策）：composer 顶边中点挂在节点底边中点下方 GAP 处，
 * 宽度屏幕恒定；下方空间不足（扣掉底部 dock 与顶部栏安全区）时翻到节点上方。
 * 返回的 x/y 是 composer 顶边中点的屏幕坐标，调用方按 translate(-50%, 0) 定位。
 */
export function composerAnchorFor(
  nodeBox: ComposerAnchorBox,
  zoom: number,
  pan: { x: number; y: number },
  viewport: ComposerViewport,
  composerWidth: number = COMPOSER_SCREEN_WIDTH,
  composerHeight: number = COMPOSER_ESTIMATED_HEIGHT,
): { x: number; y: number; flipped: boolean } {
  const centerX = (nodeBox.x + nodeBox.width / 2) * zoom + pan.x;
  const half = composerWidth / 2;
  // 视口过窄时 composer 本体居中（两侧安全退让失效也至少不偏向一边）。
  const x = viewport.width <= composerWidth + 16
    ? viewport.width / 2
    : Math.min(Math.max(centerX, half + 8), viewport.width - half - 8);
  const belowY = (nodeBox.y + nodeBox.height) * zoom + pan.y + COMPOSER_ANCHOR_GAP;
  // 底部 dock（~70px）与顶部栏（~64px）安全区。
  if (belowY + composerHeight <= viewport.height - 70) {
    return { x, y: belowY, flipped: false };
  }
  const aboveY = nodeBox.y * zoom + pan.y - COMPOSER_ANCHOR_GAP - composerHeight;
  return { x, y: Math.max(aboveY, 64), flipped: true };
}
