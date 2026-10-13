/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test } from "vitest";

import { DEFAULT_TOOLBAR_ORDER, useToolbarPrefs } from "./use-toolbar-prefs";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const STORAGE_KEY = "zhiying.canvas.toolbar";

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
  window.localStorage.clear();
});

function mountPrefs() {
  let current: ReturnType<typeof useToolbarPrefs> | null = null;
  function Harness() {
    current = useToolbarPrefs();
    return null;
  }
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<Harness />));
  return { get current() { return current!; } };
}

test("useToolbarPrefs defaults to full order and nothing hidden", () => {
  const handle = mountPrefs();
  assert.deepEqual(handle.current.order, DEFAULT_TOOLBAR_ORDER);
  assert.deepEqual(handle.current.hidden, []);
});

test("useToolbarPrefs persists order and hidden to localStorage", () => {
  const handle = mountPrefs();
  act(() => handle.current.setOrder(["hand", "add", ...DEFAULT_TOOLBAR_ORDER.filter((id) => id !== "hand" && id !== "add")]));
  act(() => handle.current.setHidden(["tutorial"]));
  const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
  assert.equal(stored.order[0], "hand");
  assert.deepEqual(stored.hidden, ["tutorial"]);
});

test("useToolbarPrefs drops unknown ids and backfills missing tools", () => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ order: ["add", "nope", "hand"], hidden: ["tutorial", "ghost"] }));
  const handle = mountPrefs();
  assert.ok(!handle.current.order.includes("nope" as never));
  assert.ok(!handle.current.hidden.includes("ghost" as never));
  // 缺的工具按默认位补齐，总数仍是全量
  assert.equal(handle.current.order.length, DEFAULT_TOOLBAR_ORDER.length);
  assert.equal(handle.current.order[0], "add");
  assert.equal(handle.current.order[1], "hand");
});

test("useToolbarPrefs falls back to defaults on corrupt storage", () => {
  window.localStorage.setItem(STORAGE_KEY, "{broken");
  const handle = mountPrefs();
  assert.deepEqual(handle.current.order, DEFAULT_TOOLBAR_ORDER);
  assert.deepEqual(handle.current.hidden, []);
});

test("useToolbarPrefs resetPrefs restores defaults", () => {
  const handle = mountPrefs();
  act(() => handle.current.setHidden(["tutorial", "history"]));
  act(() => handle.current.resetPrefs());
  assert.deepEqual(handle.current.hidden, []);
  assert.deepEqual(handle.current.order, DEFAULT_TOOLBAR_ORDER);
});
