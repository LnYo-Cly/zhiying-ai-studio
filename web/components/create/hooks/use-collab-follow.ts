"use client";

import { useEffect, useRef } from "react";

import { collapseTabs, type RemotePresence } from "@/lib/zhiying/collab/presence-store";

/**
 * follow 跟随（P2，tldraw 验证路径：camera 进 presence 免费获得）。
 * 每帧写远端视口（目标 camera 已是 100ms 节流后的平滑序列）；用户一动即退出。
 */

export function useCollabFollow({ presences, followActorId, setFollowActorId, writeCamera }: {
  presences: Map<string, RemotePresence>;
  followActorId: string | null;
  setFollowActorId: (value: string | null) => void;
  writeCamera: (pan: { x: number; y: number }, zoom: number) => void;
}) {
  const targetRef = useRef({ pan: { x: 0, y: 0 }, zoom: 1 });
  const writeRef = useRef(writeCamera);
  writeRef.current = writeCamera;

  // 目标视口来自跟随者的最新 camera
  useEffect(() => {
    if (!followActorId) return;
    const primary = collapseTabs(presences).find((presence) => presence.actorId === followActorId);
    if (primary?.camera) {
      targetRef.current = { pan: { x: primary.camera.x, y: primary.camera.y }, zoom: primary.camera.zoom };
    }
  }, [presences, followActorId]);

  // lerp 循环（误差小于 1px 直接锁定镜像）
  useEffect(() => {
    if (!followActorId) return;
    let raf = 0;
    const tick = () => {
      const current = targetRef.current;
      writeRef.current(current.pan, current.zoom);
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [followActorId]);

  // 用户一动即退出（pan/zoom/点击任一交互）
  useEffect(() => {
    if (!followActorId) return;
    const exit = () => setFollowActorId(null);
    window.addEventListener("pointerdown", exit, { capture: true });
    window.addEventListener("wheel", exit, { capture: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", exit, { capture: true });
      window.removeEventListener("wheel", exit, { capture: true });
    };
  }, [followActorId, setFollowActorId]);
}
