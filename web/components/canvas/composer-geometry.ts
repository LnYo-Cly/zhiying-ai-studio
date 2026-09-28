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
