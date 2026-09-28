"use client";

import { useCallback, useEffect, useState } from "react";

/** 画布外观偏好（对齐 canvas.best 画布外观面板）：主题模式 + 网格样式 + 批量结果排布。 */
export type CanvasAppearance = {
  /** 主题模式：dark=暗房（默认）/ light=浅色画布。 */
  theme: "dark" | "light";
  /** 网格样式：dot=点阵 / line=网格线 / none=空白。 */
  grid: "dot" | "line" | "none";
  /** 批量结果排布（G2）：spread=依次铺开 / pile=收进折叠堆叠组。 */
  resultLayout: "pile" | "spread";
};

const STORAGE_KEY = "zhiying.canvas.appearance";
const DEFAULT_APPEARANCE: CanvasAppearance = { theme: "dark", grid: "dot", resultLayout: "spread" };

function readAppearance(): CanvasAppearance {
  if (typeof window === "undefined") return DEFAULT_APPEARANCE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<CanvasAppearance>;
    return {
      theme: parsed.theme === "light" ? "light" : "dark",
      grid: parsed.grid === "line" || parsed.grid === "none" ? parsed.grid : "dot",
      resultLayout: parsed.resultLayout === "pile" ? "pile" : "spread",
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

/** 非组件侧读取当前偏好（派生结果布局等提交路径用）。 */
export function getCanvasAppearance(): CanvasAppearance {
  return readAppearance();
}

/**
 * 画布外观偏好：localStorage 持久化 + documentElement `.dark` 类切换。
 * 主题是整个应用级类（body portal/弹层跟随画布一致浅色）；本 hook 是
 * canvas 级入口——卸载时恢复 dark 默认（portal/admin 按深色首设设计）。
 * 网格样式由调用方透传给 CanvasStage 的 pattern 渲染。
 */
export function useCanvasAppearance() {
  const [appearance, setAppearanceState] = useState<CanvasAppearance>(DEFAULT_APPEARANCE);

  // 挂载后读持久化偏好（SSR 首帧保持默认 dark，避免水合闪烁）。
  useEffect(() => { setAppearanceState(readAppearance()); }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", appearance.theme === "dark");
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance)); } catch { /* 隐私模式下静默 */ }
    return () => root.classList.add("dark");
  }, [appearance]);

  const setAppearance = useCallback((patch: Partial<CanvasAppearance>) => {
    setAppearanceState((current) => ({ ...current, ...patch }));
  }, []);

  return { appearance, setAppearance };
}
