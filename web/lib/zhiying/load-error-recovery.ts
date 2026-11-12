/** 首屏动态模块加载失败的自动恢复判定。纯函数 + sessionStorage 薄封装，供两个错误边界共用。 */

export const CHUNK_RELOAD_MARKER = "zhiying:chunk-load-reload";

type MarkerStore = Pick<Storage, "getItem" | "setItem">;

const CHUNK_ERROR_PATTERNS = [
  /ChunkLoadError/i,
  /Loading chunk/i,
  /Failed to fetch dynamically imported module/i,
];

/** Next/浏览器对动态 import 失败的三种常见表述；不把普通运行时错误当成 chunk 失败。 */
export function isDynamicModuleLoadError(error: unknown): boolean {
  if (error == null || typeof error !== "object") return false;
  const value = error as { name?: unknown; message?: unknown };
  const name = typeof value.name === "string" ? value.name : "";
  const message = typeof value.message === "string" ? value.message : "";
  const text = `${name} ${message}`;
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(text));
}

/** 纯判定：仅「chunk 类错误 + 本会话尚未刷新过」才自动整页刷新。 */
export function shouldAutoReloadChunkError(error: unknown, alreadyMarked: boolean): boolean {
  return !alreadyMarked && isDynamicModuleLoadError(error);
}

/** sessionStorage 不可用/读取抛错时按「已标记」处理：无法防循环就绝不自动刷新。 */
export function readChunkReloadMarker(storage: MarkerStore | null): boolean {
  if (!storage) return true;
  try {
    return storage.getItem(CHUNK_RELOAD_MARKER) != null;
  } catch {
    return true;
  }
}

export function writeChunkReloadMarker(storage: MarkerStore | null): void {
  if (!storage) return;
  try {
    storage.setItem(CHUNK_RELOAD_MARKER, "1");
  } catch {
    // 隐私模式下不可写：错误边界仍展示恢复页，不因此再抛一次错。
  }
}

export function sessionMarkerStore(): MarkerStore | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
