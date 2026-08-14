/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { PortalFeatureRail } from "./portal-feature-rail";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

const banners = [0, 1, 2, 3, 4].map((index) => ({
  id: `banner-${index + 1}`,
  title: `创作入口 ${index + 1}`,
  imageAssetId: `asset-${index + 1}`,
  sortOrder: index + 1,
  enabled: true,
  action: { type: "route" as const, ref: "/canvas" },
}));

function renderRail(state: "loading" | "ready" | "empty" | "error", onAction = vi.fn()) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<PortalFeatureRail state={state} banners={banners} onAction={onAction} />));
  return onAction;
}

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
});

test("renders the first four banner actions as the four-item feature rail", () => {
  const onAction = renderRail("ready");
  const actions = container?.querySelectorAll("button") ?? [];

  expect(actions).toHaveLength(4);
  expect(container?.textContent).toContain("创作入口 1");
  expect(container?.textContent).toContain("创作入口 4");
  expect(container?.textContent).not.toContain("创作入口 5");
  expect(actions[0]?.className).toContain("h-[58px]");
  act(() => actions[0]?.click());
  expect(onAction).toHaveBeenCalledWith({ type: "route", ref: "/canvas" });
});

test("shows four compact loading placeholders and omits empty or failed rails", () => {
  renderRail("loading");
  expect(container?.querySelectorAll('[aria-hidden="true"]')).toHaveLength(4);
  expect(container?.textContent).toBe("");

  act(() => root?.render(<PortalFeatureRail state="empty" banners={banners} onAction={vi.fn()} />));
  expect(container?.innerHTML).toBe("");
  act(() => root?.render(<PortalFeatureRail state="error" banners={banners} onAction={vi.fn()} />));
  expect(container?.innerHTML).toBe("");
});

test("falls back to an icon only after a thumbnail load error", () => {
  renderRail("ready");
  const firstRailItem = container?.querySelector<HTMLButtonElement>("button");
  const image = firstRailItem?.querySelector("img");
  expect(image).not.toBeNull();
  if (!image || !firstRailItem) throw new Error("expected the first rail thumbnail");
  act(() => image.dispatchEvent(new Event("error")));
  expect(firstRailItem.querySelector("img")).toBeNull();
  expect(firstRailItem.querySelector("svg")).not.toBeNull();
});
