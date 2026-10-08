/** @vitest-environment jsdom */

/**
 * 局部重绘浮层与音频预览回归（两者此前函数覆盖 0%）。
 *
 * 可测的部分：控件门槛、涂抹后启用、关闭回调、缺源图时的诚实报错、音频播放态切换。
 * 不可测的部分（属真机）：canvas mask 合成的真实像素与上传。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type NodeContent, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { InpaintOverlay } from "./inpaint-overlay";
import { AudioContentPreview } from "./audio-content-preview";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// jsdom 未实现媒体播放；补最小桩，避免 toggle 抛错。
Object.defineProperty(HTMLMediaElement.prototype, "paused", { configurable: true, get() { return true; } });
HTMLMediaElement.prototype.play = function play() { return Promise.resolve(); };
HTMLMediaElement.prototype.pause = function pause() {};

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

function imageNode(withAsset: boolean): WorkflowNode {
  const result = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 }, {
    content: { kind: "image", url: IMG, ...(withAsset ? { assetId: "ast_1" } : {}) } as NodeContent,
  });
  return result.workflow.nodes.at(-1)!;
}

const byLabel = (host: HTMLElement, label: string) =>
  host.querySelector(`[aria-label="${label}"]`) as HTMLElement | null;
const btn = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll("button")].find((button) => (button.textContent ?? "").includes(label)) as HTMLButtonElement | undefined;

function loadOverlayImage() {
  const img = document.querySelector("img") as HTMLImageElement;
  Object.defineProperty(img, "naturalWidth", { value: 800, configurable: true });
  Object.defineProperty(img, "naturalHeight", { value: 600, configurable: true });
  act(() => { img.dispatchEvent(new Event("load", { bubbles: true })); });
}

function strokeOn(canvas: HTMLCanvasElement, points: Array<[number, number]>) {
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  (canvas as HTMLCanvasElement & { setPointerCapture: () => void }).setPointerCapture = () => {};
  const fire = (type: string, x: number, y: number) => {
    const event = new Event(type, { bubbles: true });
    Object.assign(event, { clientX: x, clientY: y, button: 0, pointerId: 1 });
    act(() => { canvas.dispatchEvent(event); });
  };
  fire("pointerdown", points[0]![0], points[0]![1]);
  for (const [x, y] of points.slice(1)) fire("pointermove", x, y);
  const last = points.at(-1)!;
  fire("pointerup", last[0], last[1]);
}

// ---------- InpaintOverlay ----------

test("重绘浮层渲染笔刷、提示词与操作按钮，初始禁用涂抹相关动作", () => {
  render(<InpaintOverlay node={imageNode(true)} onClose={vi.fn()} />);
  assert.ok(byLabel(document.body, "笔刷大小"), "应有笔刷大小滑杆");
  assert.ok(byLabel(document.body, "重绘提示词"), "应有提示词输入");
  assert.equal(byLabel(document.body, "撤销一笔")!.hasAttribute("disabled"), true, "无笔画时撤销应禁用");
  assert.equal(byLabel(document.body, "清空涂抹")!.hasAttribute("disabled"), true, "无笔画时清空应禁用");
  assert.equal(btn(document.body, "提交")?.disabled ?? btn(document.body, "重绘")?.disabled, true, "无笔画时提交应禁用");
});

test("重绘浮层涂抹后启用撤销/清空", () => {
  render(<InpaintOverlay node={imageNode(true)} onClose={vi.fn()} />);
  loadOverlayImage();
  strokeOn(document.querySelector("canvas") as HTMLCanvasElement, [[20, 20], [60, 60], [100, 90]]);
  assert.equal(byLabel(document.body, "撤销一笔")!.hasAttribute("disabled"), false);
  assert.equal(byLabel(document.body, "清空涂抹")!.hasAttribute("disabled"), false);
});

test("重绘浮层「撤销一笔」逐步回退，「清空涂抹」一次清空", () => {
  render(<InpaintOverlay node={imageNode(true)} onClose={vi.fn()} />);
  loadOverlayImage();
  const canvas = document.querySelector("canvas") as HTMLCanvasElement;
  strokeOn(canvas, [[10, 10], [40, 40]]);
  strokeOn(canvas, [[80, 80], [120, 120]]);
  act(() => { byLabel(document.body, "撤销一笔")!.click(); });
  assert.equal(byLabel(document.body, "撤销一笔")!.hasAttribute("disabled"), false, "撤一笔后仍应剩一笔");
  act(() => { byLabel(document.body, "撤销一笔")!.click(); });
  assert.equal(byLabel(document.body, "撤销一笔")!.hasAttribute("disabled"), true, "撤完应禁用");

  strokeOn(canvas, [[10, 10], [40, 40]]);
  act(() => { byLabel(document.body, "清空涂抹")!.click(); });
  assert.equal(byLabel(document.body, "清空涂抹")!.hasAttribute("disabled"), true, "清空后应禁用");
});

test("重绘浮层笔刷大小可调", () => {
  render(<InpaintOverlay node={imageNode(true)} onClose={vi.fn()} />);
  const brush = byLabel(document.body, "笔刷大小") as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(brush, "48");
    brush.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal((byLabel(document.body, "笔刷大小") as HTMLInputElement).value, "48");
});

test("重绘浮层关闭按钮回调 onClose", () => {
  const onClose = vi.fn();
  render(<InpaintOverlay node={imageNode(true)} onClose={onClose} />);
  act(() => { byLabel(document.body, "关闭")!.click(); });
  assert.equal(onClose.mock.calls.length, 1);
});

test("重绘浮层缺源图资产时给出诚实报错而非静默提交", () => {
  render(<InpaintOverlay node={imageNode(false)} onClose={vi.fn()} />);
  loadOverlayImage();
  strokeOn(document.querySelector("canvas") as HTMLCanvasElement, [[20, 20], [60, 60]]);
  const prompt = byLabel(document.body, "重绘提示词") as HTMLInputElement | HTMLTextAreaElement;
  const proto = prompt.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  act(() => {
    setter.call(prompt, "换成晴天");
    prompt.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const submit = [...document.querySelectorAll("button")].find((button) => /提交|重绘/.test(button.textContent ?? ""));
  assert.ok(submit, "应有提交按钮");
  act(() => { submit!.click(); });
  assert.match(document.body.textContent ?? "", /源图/, "缺源图应报错说明");
});

// ---------- AudioContentPreview ----------

test("音频预览渲染播放按钮与播放器", () => {
  const host = render(<AudioContentPreview src="https://cdn.example.test/a.mp3" />);
  assert.ok(host.querySelector("[data-audio-content-preview]"));
  assert.ok(host.querySelector("[data-audio-player-preview]"));
  assert.ok(byLabel(document.body, "播放"), "应有播放按钮");
});

test("音频预览点击后切换为暂停态", async () => {
  render(<AudioContentPreview src="https://cdn.example.test/a.mp3" />);
  await act(async () => { byLabel(document.body, "播放")!.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.ok(byLabel(document.body, "暂停"), "播放后按钮应变为暂停");
});

test("音频预览媒体加载失败时呈现破损态而非空白", () => {
  const host = render(<AudioContentPreview src="https://cdn.example.test/broken.mp3" />);
  const audio = host.querySelector("audio");
  assert.ok(audio, "应渲染 audio 元素");
  act(() => { audio!.dispatchEvent(new Event("error", { bubbles: true })); });
  assert.ok(host.querySelector("[data-media-broken]"), "加载失败应呈现破损态");
});
