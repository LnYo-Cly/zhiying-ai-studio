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
    const onPointerMove = (event: PointerEvent) => {
      const point = toCanvasPoint(event.clientX, event.clientY);
      sendPresence({ cursor: { x: point.x, y: point.y }, selectedNodeIds: selectedRef.current, camera: cameraRef.current });
    };
    viewport.addEventListener("pointermove", onPointerMove);
    return () => viewport.removeEventListener("pointermove", onPointerMove);
  }, [viewportRef, sendPresence, toCanvasPoint]);

  useEffect(() => {
    sendPresence?.({ cursor: null, selectedNodeIds, camera });
  }, [selectedNodeIds, sendPresence, camera]);
}
