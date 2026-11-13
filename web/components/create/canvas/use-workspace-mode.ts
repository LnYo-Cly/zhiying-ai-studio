"use client";

import { useCallback, useEffect, useState } from "react";
import type { ToolbarToolId } from "../hooks/use-toolbar-prefs";

/** 画布工作区的两种密度：pro = 现状（默认，老用户界面不变）；simple = 收起高级控件。 */
export type WorkspaceMode = "pro" | "simple";

export const WORKSPACE_MODE_STORAGE_KEY = "zhiying.workspace.mode";

/**
 * 简洁模式收起的高级控件白名单（按工具栏工具 id）。
 * 留下的：添加节点、抓手、缩放、缩放比例、素材库——新手第一步要用的都在。
 * 画布细节层（小地图面板）另由 canvas-toolbar 一起收起。
 */
export const SIMPLE_MODE_HIDDEN_TOOLS: ToolbarToolId[] = [
  "organize", "minimap", "edges", "snap", "appearance", "history", "shortcuts", "tutorial",
];

function readWorkspaceMode(): WorkspaceMode {
  if (typeof window === "undefined") return "pro";
  try {
    return window.localStorage.getItem(WORKSPACE_MODE_STORAGE_KEY) === "simple" ? "simple" : "pro";
  } catch {
    return "pro";
  }
}

/**
 * 工作区密度模式：localStorage 持久化，默认专业模式。
 * 首帧默认、挂载后读存量（与 useToolbarPrefs/useCanvasAppearance 同策略，避免水合翻转）。
 */
export function useWorkspaceMode() {
  const [mode, setMode] = useState<WorkspaceMode>("pro");

  useEffect(() => { setMode(readWorkspaceMode()); }, []);

  useEffect(() => {
    try { window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, mode); } catch { /* 隐私模式下静默 */ }
  }, [mode]);

  const toggleMode = useCallback(() => setMode((current) => (current === "pro" ? "simple" : "pro")), []);

  return { mode, isSimple: mode === "simple", setMode, toggleMode };
}
