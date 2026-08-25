/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));

import { ShotCandidateStrip } from "./shot-candidate-strip";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

test("存为参考：dispatch zhiying:canvas-save-reference { sourceNodeId, title }", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const events: unknown[] = [];
  const onEvent = (e: Event) => events.push((e as CustomEvent).detail);
  window.addEventListener("zhiying:canvas-save-reference", onEvent);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<ShotCandidateStrip shotNumber={3} thumbs={[{ nodeId: "img9", url: "https://storage/x.png" }]} selectedNodeId="img9" onSelect={() => {}} onMakeVariant={() => {}} onRequestEdit={() => {}} />);
    });
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="候选动作菜单"]')!;
    await act(async () => {
      const pointerDown = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
      trigger.dispatchEvent(pointerDown);
      if (!pointerDown.defaultPrevented) trigger.focus();
      trigger.click();
    });
    const item = document.body.querySelector<HTMLElement>('[data-shot-save-reference="img9"]');
    assert.ok(item, "菜单应展开且含「存为参考」项");
    await act(async () => { item.click(); });
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { sourceNodeId: "img9", title: "镜头 3 参考" });
  } finally {
    await act(async () => { root.unmount(); });
    window.removeEventListener("zhiying:canvas-save-reference", onEvent);
    container.remove();
  }
});

test("精修高清：dispatch zhiying:canvas-upscale-candidate { sourceNodeId }（仅 image 候选显示）", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const events: unknown[] = [];
  const onEvent = (e: Event) => events.push((e as CustomEvent).detail);
  window.addEventListener("zhiying:canvas-upscale-candidate", onEvent);
  const root = createRoot(container);
  const openMenu = async (thumbs: { nodeId: string; url: string; kind?: string }[]) => {
    await act(async () => {
      root.render(<ShotCandidateStrip shotNumber={3} thumbs={thumbs} selectedNodeId={thumbs[0].nodeId} onSelect={() => {}} onMakeVariant={() => {}} onRequestEdit={() => {}} />);
    });
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="候选动作菜单"]')!;
    await act(async () => {
      const pointerDown = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
      trigger.dispatchEvent(pointerDown);
      if (!pointerDown.defaultPrevented) trigger.focus();
      trigger.click();
    });
  };
  try {
    // kind 缺省（现状数据源已过滤为 image）→ 显示
    await openMenu([{ nodeId: "img9", url: "https://storage/x.png" }]);
    const item = document.body.querySelector<HTMLElement>('[data-shot-upscale="img9"]');
    assert.ok(item, "image 候选菜单应含「精修高清」项");
    await act(async () => { item.click(); });
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { sourceNodeId: "img9" });

    // kind=video → 不显示
    events.length = 0;
    await openMenu([{ nodeId: "vid1", url: "https://storage/v.mp4", kind: "video" }]);
    assert.equal(document.body.querySelector('[data-shot-upscale="vid1"]'), null, "video 候选不应显示精修高清");
  } finally {
    await act(async () => { root.unmount(); });
    window.removeEventListener("zhiying:canvas-upscale-candidate", onEvent);
    container.remove();
  }
});
