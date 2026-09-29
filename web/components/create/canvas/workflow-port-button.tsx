"use client";

import { useState } from "react";
import type { WorkflowNodeId, WorkflowPortSide } from "@/lib/zhiying/workflow-model";

export function PortButton({
  nodeId, side, active, connectable, dimmed, visible, cardHeight, zoom, onPointerDown, onClick,
}: {
  nodeId: WorkflowNodeId;
  side: WorkflowPortSide;
  active: boolean;
  connectable: boolean;
  dimmed: boolean;
  visible: boolean;
  cardHeight: number;
  zoom: number;
  onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const isInput = side === "input";
  const safeZoom = zoom > 0 ? zoom : 1;
  // 命中区/视觉 handle 屏幕定尺：尺寸走 --canvas-inv-zoom 逐帧生效（live 缩放
  // 不等 React 提交）；指针位移数学仍用 prop zoom（事件期换算世界单位）。
  const hitSize = "calc(80px * var(--canvas-inv-zoom, 1))";
  const visualSize = "calc(20px * var(--canvas-inv-zoom, 1))";
  // Clamp radius so the 20px visual stays fully inside the 80px hit circle.
  const maxOffset = Math.max(0, (80 / safeZoom - 20 / safeZoom) / 2);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [pointerInside, setPointerInside] = useState(false);
  // LibTV §11.8 follow/snap-back timing: ~80ms while the pointer is inside
  // (so the visual trails the cursor slightly), ~400ms when it returns to
  // center after the pointer leaves (a deliberate, visible "bounce").
  const [transitionMs, setTransitionMs] = useState(80);
  const [transitionEasing, setTransitionEasing] = useState("ease-out");

  function handlePointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    // Convert the screen delta back to canvas world units so the clamp math
    // matches the world-space hit circle.
    let dx = (event.clientX - cx) / safeZoom;
    let dy = (event.clientY - cy) / safeZoom;
    const dist = Math.hypot(dx, dy);
    if (dist > maxOffset) {
      const scale = maxOffset / dist;
      dx *= scale;
      dy *= scale;
    }
    setPointerInside(true);
    setTransitionMs(80);
    setTransitionEasing("ease-out");
    setOffset({ x: dx, y: dy });
  }

  // 连接源和合法目标使用同一品牌强调色，其余 handle 保持中性。
  const visualBg = connectable ? "var(--color-canvas-emphasis)" : "var(--color-surface-toolbar)";
  const visualBorder = connectable || active ? "var(--color-canvas-emphasis)" : "var(--color-line-strong)";
  const emphasisRing = "color-mix(in srgb, var(--color-canvas-emphasis) 20%, transparent)";
  const ringShadow = connectable || active ? `0 0 0 4px ${emphasisRing}` : "none";

  return (
    <button
      type="button"
      data-workflow-port
      data-node-id={nodeId}
      data-port-side={side}
      // LibTV §11.8: the hit area stays pointer-events-auto even when the
      // visual + is hidden, so the cursor entering the 80x80 circle is enough
      // to reveal it. `visible` only controls opacity.
      className="absolute z-20 touch-none rounded-full pointer-events-auto"
      style={{
        width: hitSize,
        height: hitSize,
        top: `calc(${cardHeight / 2}px - 40px * var(--canvas-inv-zoom, 1))`,
        // LibTV §11.9: shift the entire hit area outward by visualSize/2 so
        // the 20px visual "+" sits fully outside the card boundary and is
        // never occluded by the node card's background or border. The 80px
        // hit area still overlaps the card edge (by 30/zoom world units) so
        // approaching the edge from inside the card still reveals the port.
        ...(isInput ? { left: "calc(-50px * var(--canvas-inv-zoom, 1))" } : { right: "calc(-50px * var(--canvas-inv-zoom, 1))" }),
        cursor: "crosshair",
        background: "transparent",
        border: 0,
        padding: 0,
      }}
      onPointerDown={(event) => {
        // LibTV §11.8 pointer capture: keep the move/up stream anchored to
        // this handle even when the cursor leaves the hit area mid-drag.
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* noop */ }
        onPointerDown(event);
      }}
      onClick={onClick}
      onPointerEnter={() => {
        setPointerInside(true);
        setTransitionMs(80);
        setTransitionEasing("ease-out");
      }}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => {
        setPointerInside(false);
        setOffset({ x: 0, y: 0 });
        setTransitionMs(400);
        setTransitionEasing("cubic-bezier(0.16,1,0.3,1)");
      }}
      onLostPointerCapture={() => {
        setPointerInside(false);
        setOffset({ x: 0, y: 0 });
        setTransitionMs(400);
        setTransitionEasing("cubic-bezier(0.16,1,0.3,1)");
      }}
      aria-label={isInput ? "连接输入口" : "连接输出口"}
      title={isInput ? "输入口（可拖拽连线）" : "输出口（可拖拽连线）"}
    >
      {/* 常态完全隐藏（参照件语义）：inline opacity 仅在选中/连线中/指针进入
          命中区时赋值；其余交给 CSS——节点 hover 经 group-hover/node 显形。 */}
      <span
        className="pointer-events-none absolute left-1/2 top-1/2 grid place-items-center opacity-0 group-hover/node:opacity-100"
        style={{
          width: visualSize,
          height: visualSize,
          transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px)) scale(${pointerInside ? 1.15 : 1})`,
          transition: `transform ${transitionMs}ms ${transitionEasing}, opacity 200ms ease-out`,
          opacity: visible || pointerInside ? (dimmed ? 0.3 : 1) : undefined,
        }}
      >
        <svg viewBox="0 0 20 20" width="100%" height="100%" aria-hidden="true">
          <circle cx="10" cy="10" r="9.35" fill={visualBg} stroke={visualBorder} strokeWidth="1.5" />
          {ringShadow !== "none" ? <circle cx="10" cy="10" r="9.35" fill="none" stroke={emphasisRing} strokeWidth="4" /> : null}
          <path d="M10 6.5v7M6.5 10h7" stroke={connectable ? "var(--color-canvas-emphasis-foreground)" : "var(--color-ink-muted)"} strokeWidth="1.5" strokeLinecap="round" fill="none" />
        </svg>
      </span>
    </button>
  );
}
