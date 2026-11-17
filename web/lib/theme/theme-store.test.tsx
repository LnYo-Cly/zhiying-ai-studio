/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

type ThemeStore = typeof import("./theme-store");
type ThemeSnapshot = {
  theme: { mode: string; skin: string };
  setTheme: (patch: { mode?: "dark" | "light" | "system"; skin?: "graphite" | "ink" | "celadon" }) => void;
};

let store: ThemeStore;
let host: HTMLDivElement | null = null;
let root: Root | null = null;

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

beforeEach(async () => {
  // 主题 store 是模块级单例；每个用例重置模块与根元素，模拟一次新的页面加载。
  vi.resetModules();
  window.localStorage.clear();
  document.documentElement.className = "dark";
  delete document.documentElement.dataset.skin;
  store = await import("./theme-store");
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function mountTheme() {
  let current: ThemeSnapshot | null = null;
  function Harness() {
    current = store.useTheme();
    return null;
  }
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness />));
  return { get current() { return current!; } };
}

test("默认深色石墨：hydrate 保留 .dark 并同步 data-skin", () => {
  mountTheme();
  assert.equal(store.getTheme().mode, "dark");
  assert.equal(store.getTheme().skin, "graphite");
  assert.ok(document.documentElement.classList.contains("dark"));
  assert.equal(document.documentElement.dataset.skin, "graphite");
});

test("切换浅色移除 .dark，并保留存储里的其他画布偏好", () => {
  window.localStorage.setItem(store.THEME_STORAGE_KEY, JSON.stringify({ grid: "line", resultLayout: "pile" }));
  const handle = mountTheme();

  act(() => handle.current.setTheme({ mode: "light" }));

  assert.ok(!document.documentElement.classList.contains("dark"));
  const stored = JSON.parse(window.localStorage.getItem(store.THEME_STORAGE_KEY)!) as Record<string, unknown>;
  assert.equal(stored.mode, "light");
  assert.equal(stored.grid, "line");
  assert.equal(stored.resultLayout, "pile");
});

test("旧键兼容：既有 theme=light 的 zhiying.canvas.appearance 迁移为浅色模式", () => {
  window.localStorage.setItem(store.THEME_STORAGE_KEY, JSON.stringify({ theme: "light", grid: "none" }));
  store.hydrateTheme();

  assert.equal(store.getTheme().mode, "light");
  assert.ok(!document.documentElement.classList.contains("dark"));
  assert.equal(document.documentElement.dataset.skin, "graphite");
});

test("跟随系统：prefers-color-scheme 为深色时保持 .dark", () => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });

  const handle = mountTheme();
  act(() => handle.current.setTheme({ mode: "system" }));

  assert.equal(store.resolveMode("system"), "dark");
  assert.ok(document.documentElement.classList.contains("dark"));
});

test("皮肤主题包持久化并同步根元素 data-skin", () => {
  const handle = mountTheme();

  act(() => handle.current.setTheme({ skin: "celadon" }));

  assert.equal(document.documentElement.dataset.skin, "celadon");
  assert.equal(handle.current.theme.skin, "celadon");
  const stored = JSON.parse(window.localStorage.getItem(store.THEME_STORAGE_KEY)!) as Record<string, unknown>;
  assert.equal(stored.skin, "celadon");
});

test("门户与画布共享同一份主题状态（订阅同一 store）", () => {
  const handle = mountTheme();
  act(() => store.setTheme({ mode: "light", skin: "ink" }));

  assert.equal(handle.current.theme.mode, "light");
  assert.equal(handle.current.theme.skin, "ink");
  assert.equal(document.documentElement.dataset.skin, "ink");
});

test("重新挂载的页面从持久化恢复浅色，而不是回落深色", async () => {
  store.hydrateTheme();
  store.setTheme({ mode: "light", skin: "celadon" });
  assert.ok(!document.documentElement.classList.contains("dark"));

  // 模拟离开 /canvas 后重新加载任意路由：新模块实例重新读取同一存储键。
  vi.resetModules();
  const remounted = await import("./theme-store");
  remounted.hydrateTheme();

  expect(remounted.getTheme().mode).toBe("light");
  expect(remounted.getTheme().skin).toBe("celadon");
  expect(document.documentElement.classList.contains("dark")).toBe(false);
  expect(document.documentElement.dataset.skin).toBe("celadon");
});
