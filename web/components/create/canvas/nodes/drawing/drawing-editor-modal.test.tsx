/** @vitest-environment jsdom */

/**
 * 绘图编辑器弹层的宿主契约回归。
 *
 * 范围说明：tldraw 本体（画布渲染、真实 PNG 导出）属真机验收，jsdom 无法覆盖，
 * 这里 mock 掉 tldraw 模块并注入假编辑器，测的是**我们自己的编排**：
 * 取消关闭、无图形只存快照、有图形导出 blob+预览、导出失败给出错误态。
 */

import assert from "node:assert/strict";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

/** 由测试控制的假编辑器与挂载开关。 */
const fake = {
  mount: true,
  shapes: [] as string[],
  bounds: null as unknown,
  toImageError: null as Error | null,
  tool: "",
  calls: { toImage: 0 },
};

const fakeEditor = {
  store: { fake: true },
  setCurrentTool(tool: string) { fake.tool = tool; },
  getCurrentPageShapeIds: () => new Set(fake.shapes),
  getPages: () => [{ id: "page:1" }],
  getShapesPageBounds: () => fake.bounds,
  toImage: async () => {
    fake.calls.toImage += 1;
    if (fake.toImageError) throw fake.toImageError;
    return { blob: new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }) };
  },
};

vi.mock("tldraw", () => ({
  createTLStore: () => ({ mocked: true }),
  loadSnapshot: () => {},
  getSnapshot: () => ({ document: { store: {} }, session: {} }),
  Tldraw: ({ onMount }: { onMount: (editor: unknown) => void }) => {
    useEffect(() => { if (fake.mount) onMount(fakeEditor); }, [onMount]);
    return null;
  },
}));

const { DrawingEditorModal } = await import("./drawing-editor-modal");

if (typeof globalThis.ResizeObserver !== "function") {
  Object.assign(globalThis, { ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
}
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
  document.body.innerHTML = "";
  fake.mount = true;
  fake.shapes = [];
  fake.bounds = null;
  fake.toImageError = null;
  fake.calls.toImage = 0;
});

const btn = (label: string) =>
  [...document.querySelectorAll("button")].find((button) => (button.textContent ?? "").trim() === label) as HTMLButtonElement | undefined;

/** 弹层走 Radix Dialog → Portal 挂 body。 */
async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

test("弹层渲染标题、取消与保存按钮，并把当前工具设为画笔", async () => {
  render(<DrawingEditorModal title="分镜草稿" onSave={vi.fn()} onClose={vi.fn()} />);
  await flush();
  assert.match(document.body.textContent ?? "", /绘图/);
  assert.ok(document.querySelector("[role='dialog']"), "应渲染对话框");
  assert.ok(btn("取消"), "应有取消按钮");
  assert.ok(btn("保存"), "应有保存按钮");
  assert.equal(fake.tool, "draw", "挂载后应切到画笔工具");
});

test("取消按钮回调 onClose", async () => {
  const onClose = vi.fn();
  render(<DrawingEditorModal onSave={vi.fn()} onClose={onClose} />);
  await flush();
  act(() => { btn("取消")!.click(); });
  assert.equal(onClose.mock.calls.length, 1);
});

test("无图形时保存只落快照，不导出图片", async () => {
  const onSave = vi.fn();
  fake.shapes = [];
  fake.bounds = null;
  render(<DrawingEditorModal onSave={onSave} onClose={vi.fn()} />);
  await flush();
  act(() => { btn("保存")!.click(); });
  await flush();
  assert.equal(onSave.mock.calls.length, 1);
  const result = onSave.mock.calls[0]![0];
  assert.equal(result.document.shapeCount, 0);
  assert.equal(result.document.pageCount, 1);
  assert.equal(result.blob, undefined, "无图形不应产出 blob");
  assert.equal(fake.calls.toImage, 0, "无图形不应调用导出");
});

test("有图形时导出 PNG，结果含预览、图形数与 blob", async () => {
  const onSave = vi.fn();
  fake.shapes = ["shape:1", "shape:2"];
  fake.bounds = { x: 0, y: 0, w: 100, h: 50 };
  render(<DrawingEditorModal onSave={onSave} onClose={vi.fn()} />);
  await flush();
  act(() => { btn("保存")!.click(); });
  await flush();
  assert.equal(onSave.mock.calls.length, 1);
  const result = onSave.mock.calls[0]![0];
  assert.equal(result.document.shapeCount, 2);
  assert.match(String(result.document.previewUrl), /^data:image\/png;base64,/);
  assert.ok(result.blob instanceof Blob, "应产出 blob 供下游");
  assert.equal(fake.calls.toImage, 1);
});

test("导出失败时呈现错误态且不回调 onSave", async () => {
  const onSave = vi.fn();
  fake.shapes = ["shape:1"];
  fake.bounds = { x: 0, y: 0, w: 10, h: 10 };
  fake.toImageError = new Error("画布导出失败");
  render(<DrawingEditorModal onSave={onSave} onClose={vi.fn()} />);
  await flush();
  act(() => { btn("保存")!.click(); });
  await flush();
  assert.equal(onSave.mock.calls.length, 0, "导出失败不得上报成功结果");
  const alert = document.querySelector("[role='alert']");
  assert.ok(alert, "应呈现错误提示");
  assert.match(alert!.textContent ?? "", /画布导出失败/);
  assert.equal(alert!.classList.contains("text-accent-danger"), true, "错误提示应使用主题语义危险色");
  assert.equal(alert!.classList.contains("text-red-300"), false);
});

test("编辑器未挂载时点保存不误调 onSave（防御真实早退路径）", async () => {
  const onSave = vi.fn();
  fake.mount = false;
  render(<DrawingEditorModal onSave={onSave} onClose={vi.fn()} />);
  await flush();
  act(() => { btn("保存")!.click(); });
  await flush();
  assert.equal(onSave.mock.calls.length, 0);
});
