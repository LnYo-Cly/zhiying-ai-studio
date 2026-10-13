"use client";

import { useCallback, useEffect, useState } from "react";

/** 主工具栏可配置工具（设置按钮自身固定条尾，不进注册表——藏了就打不开设置了）。 */
export type ToolbarToolId =
  | "add" | "hand" | "organize" | "minimap" | "edges" | "snap"
  | "zoom" | "zoom-menu" | "appearance" | "assets" | "history" | "shortcuts" | "tutorial";

export const DEFAULT_TOOLBAR_ORDER: ToolbarToolId[] = [
  "add", "hand", "organize", "minimap", "edges", "snap",
  "zoom", "zoom-menu", "appearance", "assets", "history", "shortcuts", "tutorial",
];

export type ToolbarPrefs = { order: ToolbarToolId[]; hidden: ToolbarToolId[] };
const DEFAULT_PREFS: ToolbarPrefs = { order: DEFAULT_TOOLBAR_ORDER, hidden: [] };
const STORAGE_KEY = "zhiying.canvas.toolbar";

const KNOWN = new Set<string>(DEFAULT_TOOLBAR_ORDER);
const isToolId = (value: unknown): value is ToolbarToolId => typeof value === "string" && KNOWN.has(value);

function readPrefs(): ToolbarPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<ToolbarPrefs>;
    const storedOrder = Array.isArray(parsed.order) ? parsed.order.filter(isToolId) : [];
    // 已存缺新工具 → 按默认位追加；已存多旧工具 → 过滤。
    const order = [...storedOrder, ...DEFAULT_TOOLBAR_ORDER.filter((id) => !storedOrder.includes(id))];
    const hidden = Array.isArray(parsed.hidden) ? parsed.hidden.filter(isToolId) : [];
    return { order, hidden };
  } catch {
    return DEFAULT_PREFS;
  }
}

/**
 * 主工具栏偏好：顺序 + 显隐，localStorage 持久化。
 * 首帧默认、挂载后读存量（避免水合闪烁，与 useCanvasAppearance 同策略）。
 */
export function useToolbarPrefs() {
  const [prefs, setPrefsState] = useState<ToolbarPrefs>(DEFAULT_PREFS);

  useEffect(() => { setPrefsState(readPrefs()); }, []);

  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs)); } catch { /* 隐私模式下静默 */ }
  }, [prefs]);

  const setOrder = useCallback((order: ToolbarToolId[]) => {
    setPrefsState((current) => ({ ...current, order }));
  }, []);
  const setHidden = useCallback((hidden: ToolbarToolId[]) => {
    setPrefsState((current) => ({ ...current, hidden }));
  }, []);
  const resetPrefs = useCallback(() => { setPrefsState(DEFAULT_PREFS); }, []);

  return { order: prefs.order, hidden: prefs.hidden, setOrder, setHidden, resetPrefs };
}
