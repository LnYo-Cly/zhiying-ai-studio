/** 画布缩放分级（D）：far<0.35 / mid<0.6 / near——globals.css 按档位隐藏
 *  节点标题、空态降级为图标。只在档位变化时写属性，避免 attr churn。 */
export function writeCanvasZoomTier(viewport: HTMLElement | null, zoom: number) {
  if (!viewport) return;
  const tier = zoom < 0.35 ? "far" : zoom < 0.6 ? "mid" : "near";
  if (viewport.dataset.canvasZoomTier !== tier) viewport.dataset.canvasZoomTier = tier;
}
