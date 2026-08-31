/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { CHARACTER_LIBRARY_STATIC } from "@/lib/zhiying/character-library-static";
import { CharacterLibraryModal } from "./character-library-modal";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

function renderModal(onApply = vi.fn()) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(<CharacterLibraryModal open onOpenChange={vi.fn()} onApply={onApply} />));
  return onApply;
}

const scrollIntoView = vi.fn();
Object.assign(window.HTMLElement.prototype, { scrollIntoView });

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("角色库 Dialog 渲染精选区四联预览和 3×3 表情格", () => {
  renderModal();
  expect(document.querySelector("[data-character-library-modal]")).not.toBeNull();
  expect(document.querySelector("[data-character-feature]")).not.toBeNull();
  expect(document.querySelectorAll("[data-character-preview]")).toHaveLength(4);
  expect(document.querySelectorAll("[data-expression-cell]")).toHaveLength(9);
  expect(document.querySelectorAll("[data-multiview-panel]")).toHaveLength(4);
  const multiViewFigureTransforms = [...document.querySelectorAll("[data-multiview-panel] > g")].map((figure) => figure.getAttribute("transform"));
  expect(new Set(multiViewFigureTransforms).size).toBe(4);
  expect(document.querySelectorAll("[data-character-card]")).toHaveLength(CHARACTER_LIBRARY_STATIC.length);
  expect(document.body.textContent).toContain("应用至画布");
  expect(document.body.textContent).not.toContain("搜索");
});

test("角色筛选和横滚卡选中态驱动精选角色，应用后回调并关闭", () => {
  const onApply = renderModal();
  const filterButton = document.querySelector<HTMLButtonElement>("button[aria-label='角色筛选']")!;
  act(() => filterButton.click());
  const ancientTag = [...document.querySelectorAll<HTMLButtonElement>("[data-character-filter-menu] button")].find((button) => button.textContent === "古风")!;
  act(() => ancientTag.click());
  expect(document.querySelectorAll("[data-character-card]")).toHaveLength(2);
  expect(document.querySelector("[data-character-tags]")?.textContent).toContain("古风");

  const secondCard = document.querySelectorAll<HTMLButtonElement>("[data-character-card]")[1]!;
  act(() => secondCard.click());
  expect(secondCard.getAttribute("aria-pressed")).toBe("true");
  const applyButton = document.querySelector<HTMLButtonElement>("button[aria-label='应用至画布']")!;
  act(() => applyButton.click());
  expect(onApply).toHaveBeenCalledWith(CHARACTER_LIBRARY_STATIC[5]);
});

test("箭头推进时把选中卡滚入卡带可见范围", () => {
  renderModal();
  scrollIntoView.mockClear();
  const nextButton = document.querySelector<HTMLButtonElement>(
    "button[aria-label='下一个角色']",
  )!;

  for (let index = 0; index < CHARACTER_LIBRARY_STATIC.length - 1; index += 1) {
    act(() => nextButton.click());
  }

  const selectedCard = document.querySelector<HTMLButtonElement>(
    "[data-character-card][aria-pressed='true']",
  )!;
  expect(selectedCard.getAttribute("aria-label")).toContain(CHARACTER_LIBRARY_STATIC[5]!.name);
  expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
  expect(scrollIntoView.mock.instances.at(-1)).toBe(selectedCard);
});
