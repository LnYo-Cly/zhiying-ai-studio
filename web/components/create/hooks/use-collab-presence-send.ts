"use client";

import { useEffect, useRef } from "react";

/** 协作 P1-4：presence 发送——光标 pointermove（节流在 sendPresence 内）+ 选区变化即发。 */
export function useCollabPresenceSend({ viewportRef, sendPresence, toCanvasPoint, selectedNodeIds, camera }: {
  viewportRef: { current: HTMLDivElement | null };
  sendPresence: ((state: { cursor: { x: number; y: number } | null; selectedNodeIds: string[]; camera?: { x: number; y: number; zoom: number } | null }) => void) | undefined;
  toCanvasPoint: (clientX: number, clientY: number) => { x: number; y: number };
  selectedNodeIds: string[];
  camera: { x: number; y: number; zoom: number };
}) {
  const selectedRef = useRef(selectedNodeIds);
  selectedRef.current = selectedNodeIds;
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !sendPresence) return;
    // rAF 合并：高刷指针（120Hz+）下 pointermove 频率远超发送需求——每帧最多发一次，
    // 帧间最新坐标覆盖旧值（sendPresence 内部另有自己的发送节流）。
    let frame = 0;
    let pending: { clientX: number; clientY: number } | null = null;
    const flush = () => {
      frame = 0;
      if (!pending) return;
      const point = toCanvasPoint(pending.clientX, pending.clientY);
      pending = null;
      sendPresence({ cursor: { x: point.x, y: point.y }, selectedNodeIds: selectedRef.current, camera: cameraRef.current });
    };
    const onPointerMove = (event: PointerEvent) => {
      pending = { clientX: event.clientX, clientY: event.clientY };
      if (!frame) frame = window.requestAnimationFrame(flush);
    };
    viewport.addEventListener("pointermove", onPointerMove);
    return () => { if (frame) window.cancelAnimationFrame(frame); viewport.removeEventListener("pointermove", onPointerMove); };
  }, [viewportRef, sendPresence, toCanvasPoint]);

  useEffect(() => {
    sendPresence?.({ cursor: null, selectedNodeIds, camera });
  }, [selectedNodeIds, sendPresence, camera]);
}
