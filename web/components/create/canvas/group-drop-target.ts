"use client";

/**
 * 拖拽预览期的 drop-target 组 id 外置存储（SR §3.2 / 方案 P2 U1）：
 * 手势层在 rAF 帧里直写、命中变化才通知订阅者；GroupLayer 经 useSyncExternalStore
 * 订阅——既不走每帧 setState，也绕开会穿透 CanvasStage memo 的 props 链。
 */
let dropTargetGroupId: string | null = null;
const listeners = new Set<() => void>();

export function getGroupDropTargetId() {
  return dropTargetGroupId;
}

export function setGroupDropTargetId(next: string | null) {
  if (dropTargetGroupId === next) return;
  dropTargetGroupId = next;
  for (const listener of listeners) listener();
}

export function subscribeGroupDropTarget(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
