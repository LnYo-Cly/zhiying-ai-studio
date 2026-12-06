/** @vitest-environment jsdom */

/**
 * 裁剪 / 标注编辑器交互回归。
 *
 * 这两个组件的函数覆盖率此前是 0%：拖拽换算、夹紧、启用/禁用门槛全无保护。
 * 这里在组件内真实触发指针事件，覆盖到换算与门槛逻辑（像素绘制本身仍属真机）。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { AnnotateEditor, CropEditor } from "./image-toolbar-editors";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

function render(node: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  hosts.push({ host, root });
  return host;
}

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

const IMG = "data:image/svg+xml;base64,PHN2Zy8+";

/** 拖拽面板：rect 固定 200×100，便于把坐标换算成确定的归一化值。 */
function surface(host: HTMLElement, selector: string): HTMLElement {
  const root = host.querySelector(selector) as HTMLElement;
  const panel = root.firstElementChild as HTMLElement;
  panel.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  (panel as HTMLElement & { setPointerCapture: () => void }).setPointerCapture = () => {};
  return panel;
}

function fire(panel: HTMLElement, type: string, x: number, y: number) {
  const event = new Event(type, { bubbles: true });
  Object.assign(event, { clientX: x, clientY: y, button: 0, pointerId: 1 });
  act(() => { panel.dispatchEvent(event); });
}

const btn = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll("button")].find((button) => (button.textContent ?? "").trim() === label) as HTMLButtonElement;

// ---------- CropEditor ----------

test("CropEditor 无选区时「应用裁剪」禁用", () => {
  const host = render(<CropEditor src={IMG} onApply={vi.fn()} onBack={vi.fn()} />);
  assert.ok(host.querySelector("[data-crop-editor]"));
  assert.equal(btn(host, "应用裁剪").disabled, true);
});

test("CropEditor 拖拽出选区后启用，应用回调归一化矩形", () => {
  const onApply = vi.fn();
  const host = render(<CropEditor src={IMG} onApply={onApply} onBack={vi.fn()} />);
  const panel = surface(host, "[data-crop-editor]");
  // 从 (40,20) 拖到 (140,80)：归一化后 x=.2 y=.2 w=.5 h=.6
  fire(panel, "pointerdown", 40, 20);
  fire(panel, "pointermove", 140, 80);
  fire(panel, "pointerup", 140, 80);
  assert.equal(btn(host, "应用裁剪").disabled, false);
  act(() => btn(host, "应用裁剪").click());
  assert.equal(onApply.mock.calls.length, 1);
  const rect = onApply.mock.calls[0]![0];
  // 归一化是浮点减法（0.7-0.2），按近似比较而非精确相等。
  const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, `期望 ${expected}，实际 ${actual}`);
  near(rect.x, 0.2);
  near(rect.y, 0.2);
  near(rect.w, 0.5);
  near(rect.h, 0.6);
});

test("CropEditor 选区越界被夹在 0..1 内", () => {
  const onApply = vi.fn();
  const host = render(<CropEditor src={IMG} onApply={onApply} onBack={vi.fn()} />);
  const panel = surface(host, "[data-crop-editor]");
  fire(panel, "pointerdown", -50, -30);
  fire(panel, "pointermove", 400, 300);
  fire(panel, "pointerup", 400, 300);
  act(() => btn(host, "应用裁剪").click());
  const rect = onApply.mock.calls[0]![0];
  assert.equal(rect.x, 0);
  assert.equal(rect.y, 0);
  assert.equal(rect.w, 1);
  assert.equal(rect.h, 1);
});

test("CropEditor「返回」回调 onBack 且不触发应用", () => {
  const onApply = vi.fn();
  const onBack = vi.fn();
  const host = render(<CropEditor src={IMG} onApply={onApply} onBack={onBack} />);
  act(() => btn(host, "返回").click());
  assert.equal(onBack.mock.calls.length, 1);
  assert.equal(onApply.mock.calls.length, 0);
});

// ---------- AnnotateEditor ----------

test("AnnotateEditor 无笔画时「应用标注」「清除」均禁用", () => {
  const host = render(<AnnotateEditor src={IMG} onApply={vi.fn()} onBack={vi.fn()} />);
  assert.ok(host.querySelector("[data-annotate-editor]"));
  assert.equal(btn(host, "应用标注").disabled, true);
  assert.equal(btn(host, "清除").disabled, true);
});

test("AnnotateEditor 画一笔后可应用，回调笔画点集", () => {
  const onApply = vi.fn();
  const host = render(<AnnotateEditor src={IMG} onApply={onApply} onBack={vi.fn()} />);
  const panel = surface(host, "[data-annotate-editor]");
  fire(panel, "pointerdown", 20, 20);
  fire(panel, "pointermove", 100, 50);
  fire(panel, "pointermove", 160, 80);
  fire(panel, "pointerup", 160, 80);
  assert.equal(btn(host, "应用标注").disabled, false);
  act(() => btn(host, "应用标注").click());
  assert.equal(onApply.mock.calls.length, 1);
  const strokes = onApply.mock.calls[0]![0];
  assert.equal(strokes.length, 1);
  assert.ok(strokes[0].points.length > 1, "笔画应含多个点");
  assert.equal(strokes[0].points[0].x, 0.1);
  assert.equal(strokes[0].points[0].y, 0.2);
});

test("AnnotateEditor「清除」清空笔画并回到禁用", () => {
  const host = render(<AnnotateEditor src={IMG} onApply={vi.fn()} onBack={vi.fn()} />);
  const panel = surface(host, "[data-annotate-editor]");
  fire(panel, "pointerdown", 20, 20);
  fire(panel, "pointermove", 100, 50);
  fire(panel, "pointerup", 100, 50);
  assert.equal(btn(host, "应用标注").disabled, false);
  act(() => btn(host, "清除").click());
  assert.equal(btn(host, "应用标注").disabled, true);
  assert.equal(btn(host, "清除").disabled, true);
});

test("AnnotateEditor 切换颜色按钮存在且互斥高亮", () => {
  const host = render(<AnnotateEditor src={IMG} onApply={vi.fn()} onBack={vi.fn()} />);
  const colors = [...host.querySelectorAll('button[aria-label^="颜色"]')] as HTMLButtonElement[];
  assert.equal(colors.length, 4);
  act(() => colors[2]!.click());
  assert.equal(colors[2]!.getAttribute("aria-pressed"), "true");
  assert.equal(colors[0]!.getAttribute("aria-pressed"), "false");
  assert.equal(colors[2]!.classList.contains("ring-canvas-emphasis"), true);
  assert.equal(colors[2]!.classList.contains("ring-offset-surface-popover"), true);
  assert.equal(colors[0]!.classList.contains("ring-canvas-emphasis"), false);
  // 弹内次级按钮在浅色白底 Popover 上保留描边与输入底色，主按钮反色强调
  assert.equal(btn(host, "返回").classList.contains("border-line"), true);
  assert.equal(btn(host, "返回").classList.contains("bg-surface-input/80"), true);
  assert.equal(btn(host, "应用标注").classList.contains("bg-ink"), true);
});

test("AnnotateEditor「返回」回调 onBack", () => {
  const onBack = vi.fn();
  const host = render(<AnnotateEditor src={IMG} onApply={vi.fn()} onBack={onBack} />);
  act(() => btn(host, "返回").click());
  assert.equal(onBack.mock.calls.length, 1);
});
