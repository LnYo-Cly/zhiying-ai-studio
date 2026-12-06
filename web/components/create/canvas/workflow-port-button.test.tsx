/** @vitest-environment jsdom */

/**
 * 连线端口按钮（PortButton）回归。此前函数覆盖 17%。
 *
 * 覆盖：端口语义与可访问名、visible/dimmed 的显隐规则、指针进入/离开的吸附与回弹，
 * 以及「屏幕位移换算回世界单位后夹在命中圆内」的吸附数学（zoom=0 兜底）。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { PortButton } from "./workflow-port-button";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

type Props = Parameters<typeof PortButton>[0];

function mount(overrides: Partial<Props> = {}) {
  const onPointerDown = vi.fn();
  const onClick = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<PortButton
    nodeId={"node_1" as WorkflowNodeId}
    side="output"
    active={false}
    connectable={false}
    dimmed={false}
    visible={false}
    cardHeight={200}
    zoom={1}
    onPointerDown={onPointerDown}
    onClick={onClick}
    {...overrides}
  />));
  hosts.push({ host, root });
  const button = host.querySelector("[data-workflow-port]") as HTMLButtonElement;
  const visual = button.firstElementChild as HTMLElement;
  // 命中区固定 80×80，中心在 (100,100)，便于把屏幕位移换算成确定的世界单位。
  button.getBoundingClientRect = () => ({ left: 60, top: 60, width: 80, height: 80, right: 140, bottom: 140, x: 60, y: 60, toJSON: () => ({}) }) as DOMRect;
  (button as HTMLButtonElement & { setPointerCapture: () => void }).setPointerCapture = () => {};
  return { host, button, visual, onPointerDown, onClick };
}

// React 的 onPointerEnter/onPointerLeave 由 pointerover/pointerout 合成，直接派发 enter/leave 不会触发。
function fire(el: Element, type: string, init: Record<string, number> = {}) {
  const event = new Event(type, { bubbles: true });
  Object.assign(event, { pointerId: 1, ...init });
  act(() => { el.dispatchEvent(event); });
}

test("端口语义：侧别、节点 id 与可访问名", () => {
  const out = mount({ side: "output" });
  assert.equal(out.button.getAttribute("data-port-side"), "output");
  assert.equal(out.button.getAttribute("data-node-id"), "node_1");
  assert.equal(out.button.getAttribute("aria-label"), "连接输出口");

  const input = mount({ side: "input" });
  assert.equal(input.button.getAttribute("data-port-side"), "input");
  assert.equal(input.button.getAttribute("aria-label"), "连接输入口");
});

test("常态隐藏由 CSS 接管；指针进入后显形", () => {
  const { button, visual } = mount({ visible: false });
  assert.equal(visual.style.opacity, "", "未选中/未进入时不应内联 opacity");
  fire(button, "pointerover");
  assert.equal(visual.style.opacity, "1", "指针进入应显形");
});

test("dimmed 且可见时降低不透明度", () => {
  const { button, visual } = mount({ visible: true, dimmed: true });
  assert.equal(visual.style.opacity, "0.3");
  fire(button, "pointerover");
  assert.equal(visual.style.opacity, "0.3", "指针进入也不应覆盖 dimmed");
});

test("pointerdown 与 click 分别回调", () => {
  const { button, onPointerDown, onClick } = mount();
  fire(button, "pointerdown", { clientX: 100, clientY: 100 });
  act(() => { button.click(); });
  assert.equal(onPointerDown.mock.calls.length, 1);
  assert.equal(onClick.mock.calls.length, 1);
});

test("指针移动时位移夹在命中圆内（世界单位换算）", () => {
  const { button, visual } = mount({ zoom: 1 });
  // zoom=1 时 maxOffset=(80-20)/2=30；把指针移到中心右侧 100px
  fire(button, "pointermove", { clientX: 200, clientY: 100 });
  assert.match(visual.style.transform, /translate\(calc\(-50% \+ 30px\), calc\(-50% \+ 0px\)\)/, `实际 ${visual.style.transform}`);
  assert.equal(visual.style.transition.startsWith("transform 80ms"), true, "命中区内应使用 80ms 跟手过渡");
});

test("指针离开后回到静息位（贴卡一侧 ±25）并切 80ms 过渡", () => {
  const { button, visual } = mount({ zoom: 1 });
  fire(button, "pointermove", { clientX: 200, clientY: 100 });
  fire(button, "pointerout");
  assert.match(visual.style.transform, /translate\(calc\(-50% \+ (25|-25)px\), calc\(-50% \+ 0px\)\)/, `实际 ${visual.style.transform}`);
  assert.match(visual.style.transition, /80ms/);
  assert.doesNotMatch(visual.style.transition, /400ms/);
});

test("zoom 为 0 时按 1 兜底，不产生除零", () => {
  const { button, visual } = mount({ zoom: 0 });
  fire(button, "pointermove", { clientX: 200, clientY: 100 });
  assert.match(visual.style.transform, /translate\(calc\(-50% \+ 30px\), calc\(-50% \+ 0px\)\)/);
});

test("指针在命中圆内时视觉放大 1.15，离开后恢复", () => {
  const { button, visual } = mount();
  fire(button, "pointerover");
  assert.match(visual.style.transform, /scale\(1\.15\)/);
  fire(button, "pointerout");
  assert.match(visual.style.transform, /scale\(1\)/);
});

test("连接口用品牌强调色，非连接口保持中性", () => {
  const neutral = mount({ connectable: false });
  const accent = mount({ connectable: true });
  const circleFill = (host: HTMLElement) => host.querySelector("circle")!.getAttribute("fill");
  assert.equal(circleFill(neutral.host), "var(--color-surface-toolbar)");
  assert.equal(circleFill(accent.host), "var(--color-canvas-emphasis)");
  assert.equal(accent.host.querySelectorAll("circle").length, 1, "光环改走 CSS boxShadow，避免被 20x20 SVG 裁切");
  assert.match(accent.visual.className, /rounded-full/);
  assert.match(accent.visual.style.boxShadow, /0 0 0 4px/);
  assert.equal(neutral.visual.style.boxShadow, "none");
});

test("cardHeight 决定命中区垂直位置", () => {
  const { button } = mount({ cardHeight: 300 });
  assert.match(button.style.top, /150px/, `实际 ${button.style.top}`);
});
