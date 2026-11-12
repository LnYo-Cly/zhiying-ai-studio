/** @vitest-environment jsdom */

import { expect, test } from "vitest";
import {
  CHUNK_RELOAD_MARKER,
  isDynamicModuleLoadError,
  readChunkReloadMarker,
  shouldAutoReloadChunkError,
  writeChunkReloadMarker,
} from "./load-error-recovery";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

test("识别三类动态模块加载失败，不放行普通运行时错误", () => {
  expect(isDynamicModuleLoadError(Object.assign(new Error("Loading chunk 421 failed."), { name: "ChunkLoadError" }))).toBe(true);
  expect(isDynamicModuleLoadError(new Error("Loading chunk /_next/static/chunks/app/page.js failed"))).toBe(true);
  expect(isDynamicModuleLoadError(new TypeError("Failed to fetch dynamically imported module: https://x/chunk.js"))).toBe(true);
  expect(isDynamicModuleLoadError(new Error("渲染失败"))).toBe(false);
  expect(isDynamicModuleLoadError(null)).toBe(false);
  expect(isDynamicModuleLoadError({ name: "ChunkLoadError", message: "" })).toBe(true);
});

test("chunk 错误只自动整页刷新一次，再次失败停在恢复页", () => {
  const storage = memoryStorage();
  const error = new Error("Loading chunk 1 failed");

  expect(shouldAutoReloadChunkError(error, readChunkReloadMarker(storage))).toBe(true);
  writeChunkReloadMarker(storage);
  expect(storage.getItem(CHUNK_RELOAD_MARKER)).toBe("1");
  expect(shouldAutoReloadChunkError(error, readChunkReloadMarker(storage))).toBe(false);
  expect(shouldAutoReloadChunkError(error, readChunkReloadMarker(storage))).toBe(false);
});

test("非 chunk 错误永不触发自动刷新；无 sessionStorage 时不刷新", () => {
  const storage = memoryStorage();
  expect(shouldAutoReloadChunkError(new Error("渲染失败"), readChunkReloadMarker(storage))).toBe(false);
  expect(shouldAutoReloadChunkError(new Error("Loading chunk 1 failed"), readChunkReloadMarker(null))).toBe(false);
  expect(shouldAutoReloadChunkError(null, readChunkReloadMarker(storage))).toBe(false);
});

test("sessionStorage 抛错时读取按已标记处理（防不了循环就不刷新），不抛到错误边界", () => {
  const broken = {
    getItem: () => { throw new Error("SecurityError"); },
    setItem: () => { throw new Error("SecurityError"); },
  };
  expect(readChunkReloadMarker(broken)).toBe(true);
  expect(() => writeChunkReloadMarker(broken)).not.toThrow();
});
