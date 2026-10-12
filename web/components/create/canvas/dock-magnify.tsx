"use client";

import { motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue } from "motion/react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Dock 果冻放大（对照影策 FloatingDock 重实现，只搬度量与结构）。
 * 影策 default 度量 base 28→34（+21%）、icon 14→16、range 100、spring {mass 0.12, stiffness 220, damping 18}；
 * Zhiying 按钮 32px，按同比例换算 base 32→38、range 100、spring 原样取用。
 * 图标保持 16px 不跟放（2px 差异可忽略，省去 13 个按钮的图标拆包）。
 */
export const DOCK_MAGNIFY = { base: 32, magnified: 38, distance: 100 } as const;
const DOCK_SPRING = { mass: 0.12, stiffness: 220, damping: 18 };

/** 二次衰减 proximity：中心全放大，range 外回 base；禁用/鼠标离开回 base。纯函数可单测。 */
export function proximitySize(distance: number, base: number, magnified: number, range: number, enabled: boolean): number {
  if (!enabled || !Number.isFinite(distance)) return base;
  const proximity = 1 - Math.min(Math.abs(distance) / range, 1);
  return base + (magnified - base) * proximity * proximity;
}

type DockMagnifyState = { mouseX: MotionValue<number>; motionEnabled: boolean };
const DockMagnifyContext = createContext<DockMagnifyState | null>(null);

function coarsePointerQuery(): MediaQueryList | undefined {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
  return window.matchMedia("(pointer: coarse)");
}

/** Dock 条容器：跟踪鼠标 X，触屏/窄屏/reduced-motion 时禁用放大（与影策同条件）。 */
export function DockMagnifyBar({ children, className, ariaLabel }: { children: ReactNode; className?: string; ariaLabel?: string }) {
  const mouseX = useMotionValue(Number.POSITIVE_INFINITY);
  const reducedMotion = useReducedMotion();
  const [coarse, setCoarse] = useState(() => coarsePointerQuery()?.matches ?? false);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const media = coarsePointerQuery();
    if (!media) return;
    const sync = () => setCoarse(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    const sync = () => setNarrow(window.innerWidth < 768);
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);
  const motionEnabled = !reducedMotion && !coarse && !narrow;
  return (
    <DockMagnifyContext.Provider value={{ mouseX, motionEnabled }}>
      <motion.div
        role="toolbar"
        aria-label={ariaLabel}
        data-dock-magnify={motionEnabled || undefined}
        className={className}
        onPointerMove={(event) => { if (motionEnabled) mouseX.set(event.clientX); }}
        onPointerLeave={() => mouseX.set(Number.POSITIVE_INFINITY)}
      >
        {children}
      </motion.div>
    </DockMagnifyContext.Provider>
  );
}

/** Dock 放大项：近鼠标时外框 32→38，留在 flex 流内推开邻项。子按钮须用 size-full 吃外框尺寸。 */
export function DockMagnifyItem({ id, children }: { id: string; children: ReactNode }) {
  const state = useContext(DockMagnifyContext);
  const ref = useRef<HTMLSpanElement | null>(null);
  const fallbackX = useMotionValue(Number.POSITIVE_INFINITY);
  const distance = useTransform(state?.mouseX ?? fallbackX, (value: number) => {
    const bounds = ref.current?.getBoundingClientRect();
    if (!bounds || !Number.isFinite(value)) return Number.POSITIVE_INFINITY;
    return value - bounds.left - bounds.width / 2;
  });
  const sizeTarget = useTransform(distance, (value: number) =>
    proximitySize(value, DOCK_MAGNIFY.base, DOCK_MAGNIFY.magnified, DOCK_MAGNIFY.distance, state?.motionEnabled ?? false));
  const size = useSpring(sizeTarget, DOCK_SPRING);
  return (
    <motion.span ref={ref} data-dock-item={id} style={{ width: size, height: size }} className="grid shrink-0 place-items-center">
      {children}
    </motion.span>
  );
}
