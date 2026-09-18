/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test } from "vitest";

import { useCanvasAppearance, type CanvasAppearance } from "./use-canvas-appearance";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const STORAGE_KEY = "zhiying.canvas.appearance";

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
  window.localStorage.clear();
  document.documentElement.classList.add("dark");
});

function mountAppearance() {
  let current: { appearance: CanvasAppearance; setAppearance: (patch: Partial<CanvasAppearance>) => void } | null = null;
  function Harness() {
    current = useCanvasAppearance();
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
  assert.equal(handle.current.appearance.grid, "dot");
  assert.ok(document.documentElement.classList.contains("dark"));
});

test("useCanvasAppearance light theme removes .dark and persists", () => {
  const handle = mountAppearance();
  act(() => handle.current.setAppearance({ theme: "light" }));
  assert.ok(!document.documentElement.classList.contains("dark"));
  assert.equal(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!).theme, "light");
});

test("useCanvasAppearance grid patch merges and persists", () => {
  const handle = mountAppearance();
  act(() => handle.current.setAppearance({ grid: "line" }));
  assert.equal(handle.current.appearance.grid, "line");
  assert.equal(handle.current.appearance.theme, "dark");
  assert.equal(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!).grid, "line");
});

test("useCanvasAppearance restores persisted preference on mount", () => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme: "light", grid: "none" }));
  const handle = mountAppearance();
  assert.equal(handle.current.appearance.theme, "light");
  assert.equal(handle.current.appearance.grid, "none");
});

test("useCanvasAppearance restores dark class on unmount", () => {
  const handle = mountAppearance();
  act(() => handle.current.setAppearance({ theme: "light" }));
  act(() => root!.unmount());
  root = null;
  assert.ok(document.documentElement.classList.contains("dark"));
});
