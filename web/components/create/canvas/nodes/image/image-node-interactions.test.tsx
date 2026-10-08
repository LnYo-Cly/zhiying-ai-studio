/** @vitest-environment jsdom */

/**
 * 图像类叶子（colorgrade / compare / panorama）的交互回归。
 *
 * 这三个叶子的调色滑杆、对比模式切换、投影切换此前只有浏览器人工点击证据，
 * 函数覆盖率 20–27%，改坏不会有测试报警。这里把交互契约固化下来。
 *
 * 说明：jsdom 无 2D canvas 与图片解码，因此不断言像素输出（那部分属真机验收）；
 * 断言的是状态机与 DOM 契约——恰恰是回归最容易踩坏的部分。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type NodeContent, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { ColorgradeNodeLeaf } from "./colorgrade-node-leaf";
import { CompareNodeLeaf } from "./compare-node-leaf";
import { PanoramaNodeLeaf } from "./panorama-node-leaf";
import { PANORAMA_DEFAULT_VIEW } from "./image-transform";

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

function makeNode(kind: Parameters<typeof addWorkflowNode>[1], data: Record<string, unknown>): WorkflowNode {
  const result = addWorkflowNode(createEmptyWorkflow(), kind, { x: 0, y: 0 }, { content: { kind, data } as NodeContent });
  return result.workflow.nodes.at(-1)!;
}

const noop = () => {};

/** 受控 range 需要走原生 setter，否则 React 收不到变更。 */
function setRange(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const byLabel = (host: HTMLElement, label: string) => host.querySelector(`[aria-label="${label}"]`) as HTMLInputElement | HTMLButtonElement | null;

// ---------- colorgrade ----------

test("colorgrade 无图时空态，有图时出滑杆", () => {
  const empty = render(<ColorgradeNodeLeaf node={makeNode("colorgrade", {})} onTryAction={noop} />);
  assert.ok(empty.querySelector("[data-colorgrade-empty]"));
  const host = render(<ColorgradeNodeLeaf node={makeNode("colorgrade", { sourceUrls: [IMG] })} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-colorgrade-leaf]"));
  for (const label of ["亮度", "对比", "饱和", "色相"]) assert.ok(byLabel(host, label), `缺滑杆 ${label}`);
});

test("colorgrade 拖动亮度滑杆改变读数，复位后回到 0", () => {
  const host = render(<ColorgradeNodeLeaf node={makeNode("colorgrade", { sourceUrls: [IMG] })} onTryAction={noop} />);
  const brightness = byLabel(host, "亮度") as HTMLInputElement;
  assert.equal(brightness.value, "0");
  setRange(brightness, "40");
  assert.equal((byLabel(host, "亮度") as HTMLInputElement).value, "40");
  assert.match(host.textContent ?? "", /40/);

  const reset = [...host.querySelectorAll("button")].find((button) => (button.textContent ?? "").includes("复位"));
  assert.ok(reset, "应有复位按钮");
  act(() => reset!.click());
  assert.equal((byLabel(host, "亮度") as HTMLInputElement).value, "0");
});

test("colorgrade 四个滑杆互相独立（改一个不动其它）", () => {
  const host = render(<ColorgradeNodeLeaf node={makeNode("colorgrade", { sourceUrls: [IMG] })} onTryAction={noop} />);
  setRange(byLabel(host, "饱和") as HTMLInputElement, "-30");
  assert.equal((byLabel(host, "饱和") as HTMLInputElement).value, "-30");
  assert.equal((byLabel(host, "对比") as HTMLInputElement).value, "0");
  assert.equal((byLabel(host, "色相") as HTMLInputElement).value, "0");
});

// ---------- compare ----------

test("compare 无图时空态，有图即出对比视图", () => {
  const empty = render(<CompareNodeLeaf node={makeNode("compare", {})} onTryAction={noop} />);
  assert.ok(empty.querySelector("[data-compare-empty]"), "0 张图应空态");
  // 1 张图不再算空态：进入对比视图，缺失的一侧由槽位自己呈现失败
  const single = render(<CompareNodeLeaf node={makeNode("compare", { sourceUrls: [IMG] })} onTryAction={noop} />);
  assert.equal(single.querySelector("[data-compare-empty]"), null);
  assert.ok(single.querySelector("[data-compare-leaf]"));
  const pair = render(<CompareNodeLeaf node={makeNode("compare", { sourceUrls: [IMG, IMG] })} onTryAction={noop} />);
  assert.ok(pair.querySelector("[data-compare-leaf]"));
});

test("compare 默认滑动对比，点「切换对比模式」切到并排且可切回", () => {
  const host = render(<CompareNodeLeaf node={makeNode("compare", { sourceUrls: [IMG, IMG] })} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-compare-swipe]"), "默认应为滑动对比");
  const toggle = byLabel(host, "切换对比模式") as HTMLButtonElement;
  assert.equal(toggle.getAttribute("title"), "并排对比");

  act(() => toggle.click());
  assert.equal(host.querySelector("[data-compare-swipe]"), null, "并排模式不应再有滑动分割");
  assert.ok(host.querySelector("[data-compare-side]"));
  assert.equal((byLabel(host, "切换对比模式") as HTMLButtonElement).getAttribute("title"), "滑动对比");

  act(() => (byLabel(host, "切换对比模式") as HTMLButtonElement).click());
  assert.ok(host.querySelector("[data-compare-swipe]"), "应切回滑动对比");
});

test("compare 分割线键盘左右键微调，并在 2%–98% 处夹紧", () => {
  const host = render(<CompareNodeLeaf node={makeNode("compare", { sourceUrls: [IMG, IMG] })} onTryAction={noop} />);
  const track = host.querySelector('[aria-label="对比分割线"]') as HTMLElement;
  assert.equal(track.getAttribute("aria-valuenow"), "50");
  const press = (key: string) => act(() => { track.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });
  press("ArrowRight");
  assert.equal(track.getAttribute("aria-valuenow"), "55");
  press("ArrowLeft");
  press("ArrowLeft");
  assert.equal(track.getAttribute("aria-valuenow"), "45");
  for (let i = 0; i < 20; i++) press("ArrowRight");
  assert.equal(track.getAttribute("aria-valuenow"), "98", "上限应夹在 98%");
  for (let i = 0; i < 30; i++) press("ArrowLeft");
  assert.equal(track.getAttribute("aria-valuenow"), "2", "下限应夹在 2%");
});

test("compare 拖动分割线按轨道宽度换算位置", () => {
  const host = render(<CompareNodeLeaf node={makeNode("compare", { sourceUrls: [IMG, IMG] })} onTryAction={noop} />);
  const track = host.querySelector('[aria-label="对比分割线"]') as HTMLElement;
  track.getBoundingClientRect = () => ({ left: 100, width: 200, top: 0, height: 100, right: 300, bottom: 100, x: 100, y: 0, toJSON: () => ({}) }) as DOMRect;
  (track as HTMLElement & { setPointerCapture: () => void }).setPointerCapture = () => {};

  const fire = (type: string, clientX: number, button = 0) => {
    const event = new Event(type, { bubbles: true });
    Object.assign(event, { clientX, button, pointerId: 1 });
    act(() => { track.dispatchEvent(event); });
  };

  fire("pointerdown", 200); // (200-100)/200 = 0.5
  assert.equal(track.getAttribute("aria-valuenow"), "50");
  fire("pointermove", 300); // 1.0 → 夹到 0.98
  assert.equal(track.getAttribute("aria-valuenow"), "98");
  fire("pointerup", 300);
  fire("pointermove", 150); // 已松手：不应再动
  assert.equal(track.getAttribute("aria-valuenow"), "98", "松手后移动不应改变分割");
});

test("compare 非左键按下不进入拖拽", () => {
  const host = render(<CompareNodeLeaf node={makeNode("compare", { sourceUrls: [IMG, IMG] })} onTryAction={noop} />);
  const track = host.querySelector('[aria-label="对比分割线"]') as HTMLElement;
  track.getBoundingClientRect = () => ({ left: 0, width: 200, top: 0, height: 100, right: 200, bottom: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  (track as HTMLElement & { setPointerCapture: () => void }).setPointerCapture = () => {};
  const down = new Event("pointerdown", { bubbles: true });
  Object.assign(down, { clientX: 100, button: 2, pointerId: 1 });
  act(() => { track.dispatchEvent(down); });
  assert.equal(track.getAttribute("aria-valuenow"), "50", "右键不应拖动分割线");
});

// ---------- panorama ----------

test("panorama 无图时空态，有图时出查看器", () => {
  const empty = render(<PanoramaNodeLeaf node={makeNode("panorama", {})} onTryAction={noop} />);
  assert.ok(empty.querySelector("[data-panorama-empty]"));
  const host = render(<PanoramaNodeLeaf node={makeNode("panorama", { sourceUrls: [IMG] })} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-panorama-leaf]"));
});

test("panorama 切换球面/柱面改变 data-projection", () => {
  const host = render(<PanoramaNodeLeaf node={makeNode("panorama", { sourceUrls: [IMG], projection: "spherical" })} onTryAction={noop} />);
  const leaf = () => host.querySelector("[data-panorama-leaf]");
  assert.equal(leaf()?.getAttribute("data-projection"), "spherical");
  const toggle = [...host.querySelectorAll("button")].find((button) => (button.getAttribute("title") ?? "").includes("切换球面"));
  assert.ok(toggle, "应有投影切换按钮");
  act(() => toggle!.click());
  assert.equal(leaf()?.getAttribute("data-projection"), "cylindrical");
});

test("panorama 缩放滑杆改视角，复位视角后回默认（不是回上次值）", () => {
  const host = render(<PanoramaNodeLeaf node={makeNode("panorama", { sourceUrls: [IMG] })} onTryAction={noop} />);
  const zoom = byLabel(host, "缩放") as HTMLInputElement;
  assert.equal(zoom.value, String(PANORAMA_DEFAULT_VIEW.zoom), "初始应为默认视角");
  setRange(zoom, "2.5");
  assert.equal((byLabel(host, "缩放") as HTMLInputElement).value, "2.5");
  const reset = byLabel(host, "复位视角") as HTMLButtonElement;
  assert.ok(reset, "应有复位视角按钮");
  act(() => reset.click());
  assert.equal((byLabel(host, "缩放") as HTMLInputElement).value, String(PANORAMA_DEFAULT_VIEW.zoom));
});

test("panorama 截图回写按钮存在且可点（回写链路由宿主事件承担）", () => {
  const host = render(<PanoramaNodeLeaf node={makeNode("panorama", { sourceUrls: [IMG] })} onTryAction={noop} />);
  const capture = byLabel(host, "截图回写") as HTMLButtonElement;
  assert.ok(capture, "应有截图回写按钮");
  assert.equal(capture.disabled, false);
});
