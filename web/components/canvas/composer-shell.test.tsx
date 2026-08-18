/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import { ComposerChip, ComposerControls, ComposerInputArea, ComposerPill, ComposerSendButton, ComposerSurface } from "./composer-shell";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

function render(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(node));
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("surface variants expose data attribute for node and panel contexts", () => {
  render(<><ComposerSurface variant="node" /><ComposerSurface variant="panel" /></>);
  const surfaces = [...document.querySelectorAll("[data-composer-surface]")];
  expect(surfaces.map((item) => item.getAttribute("data-composer-surface"))).toEqual(["node", "panel"]);
});

test("input area shows overlay placeholder only when draft is empty", () => {
  render(<ComposerInputArea placeholder="写下你想讲的故事" showPlaceholder><input /></ComposerInputArea>);
  const area = document.querySelector("[data-composer-input-area]");
  expect(area?.querySelector("p")?.textContent).toContain("写下你想讲的故事");
  act(() => root?.render(<ComposerInputArea placeholder="写下你想讲的故事" showPlaceholder={false}><input value="草稿" /></ComposerInputArea>));
  expect(document.querySelector("[data-composer-input-area]")?.querySelector("p")).toBeNull();
});

test("pill renders label; send button honours disabled; chip exposes removal", () => {
  let removed = false;
  render(<><ComposerPill label="角色库" /><ComposerSendButton disabled /><ComposerChip label="视频节点 1" kind="视频" onRemove={() => { removed = true; }} /></>);
  const pill = [...document.querySelectorAll("button")].find((item) => item.textContent.includes("角色库"));
  expect(pill).toBeTruthy();
  const send = document.querySelector("button[aria-label=发送]") as HTMLButtonElement;
  expect(send?.disabled).toBe(true);
  const remove = document.querySelector("[data-composer-chip] button") as HTMLButtonElement;
  act(() => remove.click());
  expect(removed).toBe(true);
});

test("controls merges className without dropping flex layout", () => {
  // rest.className 覆盖会把底栏打成 block 竖排（实测 660×365）
  render(<ComposerControls className="relative" data-composer-bottom-bar><span>a</span><span>b</span></ComposerControls>);
  const bar = document.querySelector("[data-composer-controls]") as HTMLElement;
  expect(bar.className).toContain("flex");
  expect(bar.className).toContain("relative");
  expect(bar.getAttribute("data-composer-bottom-bar")).not.toBeNull();
});
