"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { readThemeStorage, writeThemeStorage } from "./theme-storage";

/** 全站明暗模式：follow 系统偏好时由 `prefers-color-scheme` 决定实际色阶。 */
export type ThemeMode = "dark" | "light" | "system";
export type ResolvedThemeMode = "dark" | "light";
/** 内置原创皮肤主题包：graphite=冷峻石墨（既有深色基线）/ ink=水墨宣纸 / celadon=青瓷云观。 */
export type ThemeSkin = "graphite" | "ink" | "celadon";
export type ThemeState = { mode: ThemeMode; skin: ThemeSkin };

export const DEFAULT_THEME: ThemeState = { mode: "dark", skin: "graphite" };
export { THEME_STORAGE_KEY } from "./theme-storage";

const MODES: readonly ThemeMode[] = ["dark", "light", "system"];
const SKINS: readonly ThemeSkin[] = ["graphite", "ink", "celadon"];

function isMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && (MODES as readonly string[]).includes(value);
}

function isSkin(value: unknown): value is ThemeSkin {
  return typeof value === "string" && (SKINS as readonly string[]).includes(value);
}

/** 读持久化主题；旧版只写 `theme: "dark" | "light"`，迁移为首选模式。 */
export function readTheme(): ThemeState {
  const stored = readThemeStorage();
  return {
    mode: isMode(stored.mode) ? stored.mode : stored.theme === "light" ? "light" : "dark",
    skin: isSkin(stored.skin) ? stored.skin : DEFAULT_THEME.skin,
  };
}

let themeState: ThemeState = DEFAULT_THEME;
let hydrated = false;
let systemListenerBound = false;
const listeners = new Set<() => void>();

export function getTheme(): ThemeState {
  return themeState;
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify() {
  for (const listener of listeners) listener();
}

function darkQuery(): MediaQueryList | null {
  return typeof window === "undefined" || typeof window.matchMedia !== "function" ? null : window.matchMedia("(prefers-color-scheme: dark)");
}

export function resolveMode(mode: ThemeMode): ResolvedThemeMode {
  if (mode !== "system") return mode;
  return darkQuery()?.matches ? "dark" : "light";
}

function applyRootTheme(state: ThemeState) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", resolveMode(state.mode) === "dark");
  root.dataset.skin = state.skin;
}

/** 跟随系统时，媒体查询变化要同步根元素；只绑定一次。 */
function bindSystemListener() {
  if (systemListenerBound) return;
  const query = darkQuery();
  if (!query) return;
  systemListenerBound = true;
  query.addEventListener("change", () => applyRootTheme(themeState));
}

/** 首帧后把持久化主题写到 documentElement；门户 / 画布 / 设置共用同一份状态。 */
export function hydrateTheme(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  themeState = readTheme();
  applyRootTheme(themeState);
  bindSystemListener();
  notify();
}

export function setTheme(patch: Partial<ThemeState>): ThemeState {
  themeState = { ...themeState, ...patch };
  writeThemeStorage({ mode: themeState.mode, skin: themeState.skin });
  applyRootTheme(themeState);
  notify();
  return themeState;
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribeTheme, getTheme, getTheme);
  useEffect(() => {
    hydrateTheme();
  }, []);
  const update = useCallback((patch: Partial<ThemeState>) => {
    setTheme(patch);
  }, []);
  return { theme, setTheme: update };
}

function subscribeSystemTheme(listener: () => void): () => void {
  const query = darkQuery();
  if (!query) return () => undefined;
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

function readSystemMode(): ResolvedThemeMode {
  return darkQuery()?.matches ? "dark" : "light";
}

/** 当前实际生效的明暗（system 归一到 dark/light），画布按它选择各自的预设。 */
export function useResolvedMode(): ResolvedThemeMode {
  const { theme } = useTheme();
  const systemMode = useSyncExternalStore(subscribeSystemTheme, readSystemMode, () => "dark" as const);
  return theme.mode === "system" ? systemMode : theme.mode;
}
