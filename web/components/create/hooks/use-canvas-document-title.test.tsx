/** @vitest-environment jsdom */

/**
 * 画布标签页标题（E2）回归：项目名同步、空名回退、后台完成计数与回前台清零、卸载恢复原标题。
 */

import assert from "node:assert/strict";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, test } from "vitest";

import { useCanvasDocumentTitle } from "./use-canvas-document-title";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;
let setTitle: (title: string) => void = () => undefined;

function Harness({ initial }: { initial: string }) {
  const [title, updateTitle] = useState(initial);
  setTitle = updateTitle;
  useCanvasDocumentTitle(title);
  return null;
}

function mount(initial: string) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(<Harness initial={initial} />));
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
}

beforeEach(() => {
  document.title = "";
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  Reflect.deleteProperty(document, "hidden");
  Reflect.deleteProperty(document, "visibilityState");
  document.title = "";
});

test("前台常规态把项目名同步到 document.title", () => {
  mount("我的短剧");
  assert.equal(document.title, "我的短剧 · 知影");

  act(() => setTitle("第二集：夜航"));
  assert.equal(document.title, "第二集：夜航 · 知影");
});

test("空白项目名回退到未命名工作区", () => {
  mount("   ");
  assert.equal(document.title, "未命名工作区 · 知影");
});

test("后台生成完成事件累加计数，回到前台清零", () => {
  mount("我的短剧");
  setHidden(true);

  act(() => { window.dispatchEvent(new CustomEvent("zhiying:bg-generation-completed")); });
  assert.equal(document.title, "(1) 我的短剧 · 知影");

  act(() => { window.dispatchEvent(new CustomEvent("zhiying:bg-generation-completed")); });
  assert.equal(document.title, "(2) 我的短剧 · 知影");

  setHidden(false);
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
  assert.equal(document.title, "我的短剧 · 知影");
});

test("前台收到后台完成事件不计数", () => {
  mount("我的短剧");
  act(() => { window.dispatchEvent(new CustomEvent("zhiying:bg-generation-completed")); });
  assert.equal(document.title, "我的短剧 · 知影");
});

test("卸载恢复进入前的原始标题", () => {
  document.title = "首页 · 知影";
  mount("我的短剧");
  assert.equal(document.title, "我的短剧 · 知影");

  act(() => root!.unmount());
  root = null;
  assert.equal(document.title, "首页 · 知影");
});
