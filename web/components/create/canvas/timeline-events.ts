"use client";

/**
 * 时间线事件常量与派发入口独立成轻模块：资产板/剪辑页签共享事件名与派发函数，
 * 不必为了它们把 film-workspace-surface（时间线编辑器整链）拖进 /canvas 首编译图。
 */

/** 资产板「投递到时间线」自定义事件（与 zhiying:canvas-upload-media 同一惯例）。 */
export const TIMELINE_DELIVER_EVENT = "zhiying:timeline-deliver";
/** 成片节点双击「打开剪辑页签」事件：detail.nodeId 指定要激活的时间线节点。 */
export const TIMELINE_OPEN_EVENT = "zhiying:timeline-open";

/** 资产双击投递入口（资产板行/剪辑页签双击共用）：派发事件，surface 侧监听落轨。 */
export function dispatchTimelineDeliver(assetId: string, nodeId?: string) {
  window.dispatchEvent(
    new CustomEvent(TIMELINE_DELIVER_EVENT, { detail: { assetId, nodeId } }),
  );
}
