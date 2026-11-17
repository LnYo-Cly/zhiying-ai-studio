"use client";

import { useCallback, useEffect, useState } from "react";

import { readThemeStorage, writeThemeStorage } from "@/lib/theme/theme-storage";
import { readTheme, resolveMode, useResolvedMode, useTheme, type ResolvedThemeMode, type ThemeMode, type ThemeSkin } from "@/lib/theme/theme-store";

export type CanvasGrid = "dot" | "line" | "none";
/** 画布底色阶：浅色（default/soft/warm）与深色（default/deep/slate）各自一套。 */
export type CanvasSurfaceTone = "default" | "soft" | "warm" | "deep" | "slate";

/** 画布外观偏好：全站明暗 + 皮肤，加当前明暗模式自己的画布底色/网格与批量结果排布。 */
export type CanvasAppearance = {
  /** 明暗模式（与全站主题联动，含跟随系统）。 */
  theme: ThemeMode;
  /** 实际生效的色阶，决定下面 grid / surfaceTone 取哪一套预设。 */
  resolvedTheme: ResolvedThemeMode;
  skin: ThemeSkin;
  grid: CanvasGrid;
  surfaceTone: CanvasSurfaceTone;
  /** 批量结果排布（G2）：spread=依次铺开 / pile=收进折叠堆叠组。 */
  resultLayout: "pile" | "spread";
};

type CanvasModePreset = { grid: CanvasGrid; surfaceTone: CanvasSurfaceTone };
type CanvasPresets = { light: CanvasModePreset; dark: CanvasModePreset; resultLayout: "pile" | "spread" };

const DEFAULT_PRESETS: CanvasPresets = {
  light: { grid: "dot", surfaceTone: "default" },
  dark: { grid: "dot", surfaceTone: "default" },
  resultLayout: "spread",
};

const GRIDS: readonly CanvasGrid[] = ["dot", "line", "none"];
const TONES: Record<ResolvedThemeMode, readonly CanvasSurfaceTone[]> = {
  light: ["default", "soft", "warm"],
  dark: ["default", "deep", "slate"],
};

export const CANVAS_GRID_OPTIONS: readonly { id: CanvasGrid; label: string }[] = [
  { id: "dot", label: "点阵" },
  { id: "line", label: "网格线" },
  { id: "none", label: "空白" },
];

export const CANVAS_SURFACE_TONE_OPTIONS: Record<ResolvedThemeMode, readonly { id: CanvasSurfaceTone; label: string }[]> = {
  light: [
    { id: "default", label: "默认" },
    { id: "soft", label: "柔白" },
    { id: "warm", label: "暖白" },
  ],
  dark: [
    { id: "default", label: "默认" },
    { id: "deep", label: "深墨" },
    { id: "slate", label: "石青" },
  ],
};

export const CANVAS_RESULT_LAYOUT_OPTIONS: readonly { id: CanvasAppearance["resultLayout"]; label: string }[] = [
  { id: "spread", label: "依次铺开" },
  { id: "pile", label: "折叠堆叠" },
];

function isGrid(value: unknown): value is CanvasGrid {
  return typeof value === "string" && (GRIDS as readonly string[]).includes(value);
}

function isTone(mode: ResolvedThemeMode, value: unknown): value is CanvasSurfaceTone {
  return typeof value === "string" && (TONES[mode] as readonly string[]).includes(value);
}

function readPresets(): CanvasPresets {
  const stored = readThemeStorage();
  const rawCanvas = stored.canvas && typeof stored.canvas === "object" ? (stored.canvas as Record<string, unknown>) : {};
  // 旧版把 theme/grid 平铺在同一个键上：把旧 grid 迁移为「旧 theme 所在模式」的预设。
  const legacyMode: ResolvedThemeMode = stored.theme === "light" ? "light" : "dark";
  const legacyGrid = isGrid(stored.grid) ? stored.grid : null;
  const readMode = (mode: ResolvedThemeMode): CanvasModePreset => {
    const entry = rawCanvas[mode] && typeof rawCanvas[mode] === "object" ? (rawCanvas[mode] as Record<string, unknown>) : {};
    return {
      grid: isGrid(entry.grid) ? entry.grid : mode === legacyMode && legacyGrid ? legacyGrid : "dot",
      surfaceTone: isTone(mode, entry.surfaceTone) ? entry.surfaceTone : "default",
    };
  };
  return {
    light: readMode("light"),
    dark: readMode("dark"),
    resultLayout: stored.resultLayout === "pile" ? "pile" : "spread",
  };
}

function writePresets(presets: CanvasPresets) {
  writeThemeStorage({ canvas: { light: presets.light, dark: presets.dark }, resultLayout: presets.resultLayout });
}

/** 非组件侧读取当前偏好（派生结果布局等提交路径用）。 */
export function getCanvasAppearance(): CanvasAppearance {
  const theme = readTheme();
  const presets = readPresets();
  const resolvedTheme = resolveMode(theme.mode);
  return { theme: theme.mode, resolvedTheme, skin: theme.skin, ...presets[resolvedTheme], resultLayout: presets.resultLayout };
}

/**
 * 画布外观偏好：明暗/皮肤走全站主题 store（门户、画布、设置共享，离开画布不重置），
 * 画布底色与网格按浅色/深色各自记忆，来回切换恢复各自上次选定的预设。
 */
export function useCanvasAppearance() {
  const { theme, setTheme } = useTheme();
  const resolvedTheme = useResolvedMode();
  const [presets, setPresets] = useState<CanvasPresets>(DEFAULT_PRESETS);

  // 挂载后读持久化偏好（SSR 首帧保持默认 dark，避免水合闪烁）。
  useEffect(() => {
    setPresets(readPresets());
  }, []);

  const setAppearance = useCallback((patch: Partial<CanvasAppearance>) => {
    if (patch.theme || patch.skin) {
      setTheme({ ...(patch.theme ? { mode: patch.theme } : {}), ...(patch.skin ? { skin: patch.skin } : {}) });
    }
    if (patch.grid === undefined && patch.surfaceTone === undefined && patch.resultLayout === undefined) return;
    // 同批下发 theme + 底色时，落到切换后模式自己的预设槽。
    const targetMode = patch.theme ? resolveMode(patch.theme) : resolvedTheme;
    const next: CanvasPresets = {
      ...presets,
      [targetMode]: {
        grid: patch.grid ?? presets[targetMode].grid,
        surfaceTone: patch.surfaceTone ?? presets[targetMode].surfaceTone,
      },
      resultLayout: patch.resultLayout ?? presets.resultLayout,
    };
    setPresets(next);
    writePresets(next);
  }, [presets, resolvedTheme, setTheme]);

  const active = presets[resolvedTheme];
  return {
    appearance: {
      theme: theme.mode,
      resolvedTheme,
      skin: theme.skin,
      grid: active.grid,
      surfaceTone: active.surfaceTone,
      resultLayout: presets.resultLayout,
    } satisfies CanvasAppearance,
    setAppearance,
  };
}
