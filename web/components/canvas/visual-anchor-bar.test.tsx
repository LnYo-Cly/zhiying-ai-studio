/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { VisualAnchorBar } from "./visual-anchor-bar";
import type { VisualAnchorItem } from "./visual-anchor-summary";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(node));
  return container;
}

const SAMPLE_ANCHORS: VisualAnchorItem[] = [
  {
    id: "anchor:char1",
    kind: "character",
    label: "林晚",
    previewUrl: "https://cdn.example/linwan.png",
    constraintText: "角色「林晚」外貌锁定：黑长直、红色风衣",
  },
  {
    id: "style:noir",
    kind: "style",
    label: "霓虹胶片",
    constraintText: "画风锁定「霓虹胶片」：冷蓝高对比",
  },
];

test("renders zero DOM when there are no visual anchors", () => {
  const view = render(<VisualAnchorBar anchors={[]} mutedIds={[]} onToggle={vi.fn()} />);
  expect(view.querySelector("[data-visual-anchor-bar]")).toBeNull();
  expect(view.innerHTML).toBe("");
});

test("renders locked anchor chips with thumbnail, count, constraint title, and mute toggle", () => {
  const onToggle = vi.fn();
  const view = render(
    <VisualAnchorBar anchors={SAMPLE_ANCHORS} mutedIds={["style:noir"]} onToggle={onToggle} />,
  );

  const bar = view.querySelector("[data-visual-anchor-bar]");
  expect(bar).not.toBeNull();
  expect(view.querySelector("[data-visual-anchor-count]")?.textContent).toBe("1/2");

  const charChip = view.querySelector<HTMLButtonElement>('[data-visual-anchor-chip="anchor:char1"]');
  const styleChip = view.querySelector<HTMLButtonElement>('[data-visual-anchor-chip="style:noir"]');
  expect(charChip?.getAttribute("aria-pressed")).toBe("true");
  expect(charChip?.getAttribute("data-anchor-active")).toBe("true");
  expect(charChip?.title).toBe("角色「林晚」外貌锁定：黑长直、红色风衣");
  expect(charChip?.querySelector("img")?.getAttribute("src")).toBe("https://cdn.example/linwan.png");

  expect(styleChip?.getAttribute("aria-pressed")).toBe("false");
  expect(styleChip?.getAttribute("data-anchor-active")).toBe("false");
  expect(styleChip?.innerHTML).toContain("line-through");

  act(() => { charChip?.click(); });
  expect(onToggle).toHaveBeenCalledWith("anchor:char1");
});
