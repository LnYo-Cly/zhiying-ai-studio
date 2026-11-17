/**
 * 主题与画布外观共用同一个 localStorage 键：既有版本把 `theme` / `grid` /
 * `resultLayout` 平铺写进 `zhiying.canvas.appearance`，这里保持键不变，
 * 由主题 store（明暗 + 皮肤）与画布外观 hook（各模式预设）分段读写。
 */
export const THEME_STORAGE_KEY = "zhiying.canvas.appearance";

export type ThemeStorageRecord = Record<string, unknown>;

export function readThemeStorage(): ThemeStorageRecord {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as ThemeStorageRecord) : {};
  } catch {
    return {};
  }
}

export function writeThemeStorage(patch: ThemeStorageRecord): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ ...readThemeStorage(), ...patch }));
  } catch {
    // 隐私模式 / 配额写满：主题只保留在当前会话，不阻塞交互。
  }
}
