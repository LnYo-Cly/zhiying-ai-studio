/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, test, vi } from "vitest";

type HookModule = typeof import("./use-canvas-appearance");
type ThemeStore = typeof import("@/lib/theme/theme-store");
type Appearance = ReturnType<HookModule["useCanvasAppearance"]>["appearance"];

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const STORAGE_KEY = "zhiying.canvas.appearance";

let mod: HookModule;
let store: ThemeStore;
let host: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(async () => {
  // 主题 store 是模块级单例：每个用例重置模块，等价于一次新的页面加载。
  vi.resetModules();
  window.localStorage.clear();
  document.documentElement.className = "dark";
  delete document.documentElement.dataset.skin;
  mod = await import("./use-canvas-appearance");
  store = await import("@/lib/theme/theme-store");
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

function mountAppearance() {
  let current: { appearance: Appearance; setAppearance: (patch: Partial<Appearance>) => void } | null = null;
  function Harness() {
    current = mod.useCanvasAppearance();
    return null;
  }
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<Harness />));
  return { get current() { return current!; } };
}

test("useCanvasAppearance defaults to dark + dot and keeps .dark on documentElement", () => {
  const handle = mountAppearance();
  assert.equal(handle.current.appearance.theme, "dark");
  assert.equal(handle.current.appearance.resolvedTheme, "dark");
  assert.equal(handle.current.appearance.grid, "dot");
  assert.equal(handle.current.appearance.surfaceTone, "default");
  assert.equal(handle.current.appearance.skin, "graphite");
  assert.ok(document.documentElement.classList.contains("dark"));
});

test("useCanvasAppearance light theme removes .dark and persists the shared mode", () => {
  const handle = mountAppearance();
  act(() => handle.current.setAppearance({ theme: "light" }));
  assert.ok(!document.documentElement.classList.contains("dark"));
  assert.equal(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!).mode, "light");
});

test("useCanvasAppearance grid patch merges and persists per mode", () => {
  const handle = mountAppearance();
  act(() => handle.current.setAppearance({ grid: "line", surfaceTone: "slate" }));
  assert.equal(handle.current.appearance.grid, "line");
  assert.equal(handle.current.appearance.surfaceTone, "slate");
  assert.equal(handle.current.appearance.theme, "dark");
  const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
  assert.equal(stored.canvas.dark.grid, "line");
  assert.equal(stored.canvas.dark.surfaceTone, "slate");
});

test("useCanvasAppearance restores persisted per-mode preference on mount", () => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
    mode: "light",
    skin: "ink",
    resultLayout: "pile",
    canvas: { light: { grid: "none", surfaceTone: "warm" } },
  }));
  const handle = mountAppearance();
  assert.equal(handle.current.appearance.theme, "light");
  assert.equal(handle.current.appearance.resolvedTheme, "light");
  assert.equal(handle.current.appearance.skin, "ink");
  assert.equal(handle.current.appearance.grid, "none");
  assert.equal(handle.current.appearance.surfaceTone, "warm");
  assert.equal(handle.current.appearance.resultLayout, "pile");
  assert.equal(document.documentElement.dataset.skin, "ink");
});

test("旧存储迁移：theme=light + grid=none 落到浅色画布预设", () => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme: "light", grid: "none" }));
  const handle = mountAppearance();
  assert.equal(handle.current.appearance.theme, "light");
  assert.equal(handle.current.appearance.grid, "none");
});

test("浅色/深色各自独立记忆画布底色与网格，来回切换精确恢复", () => {
  const handle = mountAppearance();

  act(() => handle.current.setAppearance({ grid: "line", surfaceTone: "slate" }));
  act(() => handle.current.setAppearance({ theme: "light" }));
  assert.equal(handle.current.appearance.grid, "dot", "浅色沿用自己上次的默认预设");
  assert.equal(handle.current.appearance.surfaceTone, "default");

  act(() => handle.current.setAppearance({ grid: "none", surfaceTone: "warm" }));
  act(() => handle.current.setAppearance({ theme: "dark" }));
  assert.equal(handle.current.appearance.grid, "line");
  assert.equal(handle.current.appearance.surfaceTone, "slate");

  act(() => handle.current.setAppearance({ theme: "light" }));
  assert.equal(handle.current.appearance.grid, "none");
  assert.equal(handle.current.appearance.surfaceTone, "warm");

  const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
  assert.deepEqual(stored.canvas.dark, { grid: "line", surfaceTone: "slate" });
  assert.deepEqual(stored.canvas.light, { grid: "none", surfaceTone: "warm" });
});

test("离开画布不再把用户选择的浅色强制重置回深色", () => {
  const handle = mountAppearance();
  act(() => handle.current.setAppearance({ theme: "light" }));
  act(() => root!.unmount());
  root = null;

  assert.ok(!document.documentElement.classList.contains("dark"));
  assert.equal(store.getTheme().mode, "light");
});

test("getCanvasAppearance 非组件侧读取当前模式、预设与皮肤", () => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
    mode: "light",
    skin: "celadon",
    resultLayout: "pile",
    canvas: { light: { grid: "line", surfaceTone: "soft" } },
  }));
  const appearance = mod.getCanvasAppearance();
  assert.equal(appearance.theme, "light");
  assert.equal(appearance.skin, "celadon");
  assert.equal(appearance.grid, "line");
  assert.equal(appearance.surfaceTone, "soft");
  assert.equal(appearance.resultLayout, "pile");
});
