/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, test, vi } from "vitest";
import { ComposerReferenceCards, type ComposerReferenceCard } from "./composer-reference-cards";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];
function mount(ui: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(ui));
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

const REFS: ComposerReferenceCard[] = [
  {
    referenceId: "ref_1",
    edgeId: "edge_1",
    sourceNodeId: "node_1",
    sourceNodeKind: "image",
    slot: "reference",
    ordinal: 1,
    sourceTitle: "女主正面",
    sourceKindLabel: "图片",
    badgeLabel: "图1",
    previewUrl: "https://cdn/1.png",
  },
  {
    referenceId: "ref_2",
    edgeId: "edge_2",
    sourceNodeId: "node_2",
    sourceNodeKind: "image",
    slot: "reference",
    ordinal: 2,
    sourceTitle: "天台夜景",
    sourceKindLabel: "图片",
    badgeLabel: "图2",
    previewUrl: "https://cdn/2.png",
  },
  {
    referenceId: "ref_3",
    edgeId: "edge_3",
    sourceNodeId: "node_3",
    sourceNodeKind: "image",
    slot: "reference",
    ordinal: 3,
    sourceTitle: "服装细节",
    sourceKindLabel: "图片",
    badgeLabel: "图3",
    previewUrl: "https://cdn/3.png",
  },
];

describe("ComposerReferenceCards: 权重徽标与拖拽排序", () => {
  test("渲染 #1 首参考、#2、#3 徽标；不传 onReorder 时保持向后兼容不渲染排序控件", () => {
    const host = mount(<ComposerReferenceCards references={REFS} onRemove={vi.fn()} />);
    const badges = [...host.querySelectorAll("[data-ref-rank-badge]")].map((el) => el.textContent?.trim());
    assert.deepEqual(badges, ["#1 首参考", "#2", "#3"]);
    assert.equal(host.querySelector('[data-reference-card="ref_1"]')?.getAttribute("data-ref-primary"), "true");
    assert.equal(host.querySelector("[data-ref-order-controls]"), null);
  });

  test("传入 onReorder 时支持「设为首图」「左移」「右移」快捷排序且不误触 onFocus", () => {
    const onReorder = vi.fn();
    const onFocus = vi.fn();
    const host = mount(
      <ComposerReferenceCards references={REFS} onRemove={vi.fn()} onFocus={onFocus} onReorder={onReorder} />,
    );

    act(() => {
      host.querySelector<HTMLButtonElement>('[data-ref-move-front="ref_3"]')!.click();
    });
    assert.deepEqual(
      onReorder.mock.calls[0][0].map((r: ComposerReferenceCard) => r.referenceId),
      ["ref_3", "ref_1", "ref_2"],
    );

    act(() => {
      host.querySelector<HTMLButtonElement>('[data-ref-move-left="ref_2"]')!.click();
    });
    assert.deepEqual(
      onReorder.mock.calls[1][0].map((r: ComposerReferenceCard) => r.referenceId),
      ["ref_2", "ref_1", "ref_3"],
    );

    act(() => {
      host.querySelector<HTMLButtonElement>('[data-ref-move-right="ref_1"]')!.click();
    });
    assert.deepEqual(
      onReorder.mock.calls[2][0].map((r: ComposerReferenceCard) => r.referenceId),
      ["ref_2", "ref_1", "ref_3"],
    );
    assert.equal(onFocus.mock.calls.length, 0);
  });

  test("支持 HTML5 拖拽重排（dragstart → dragover → drop）", () => {
    const onReorder = vi.fn();
    const host = mount(<ComposerReferenceCards references={REFS} onRemove={vi.fn()} onReorder={onReorder} />);
    const card0 = host.querySelector<HTMLElement>('[data-reference-card="ref_1"]')!;
    const card2 = host.querySelector<HTMLElement>('[data-reference-card="ref_3"]')!;
    assert.equal(card0.getAttribute("draggable"), "true");

    const store: Record<string, string> = {};
    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      setData: (type: string, val: string) => { store[type] = val; },
      getData: (type: string) => store[type] ?? "",
    };

    act(() => {
      const start = new Event("dragstart", { bubbles: true, cancelable: true });
      Object.defineProperty(start, "dataTransfer", { value: dataTransfer });
      card0.dispatchEvent(start);
    });
    act(() => {
      const over = new Event("dragover", { bubbles: true, cancelable: true });
      Object.defineProperty(over, "dataTransfer", { value: dataTransfer });
      card2.dispatchEvent(over);
    });
    act(() => {
      const drop = new Event("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(drop, "dataTransfer", { value: dataTransfer });
      card2.dispatchEvent(drop);
    });

    assert.equal(onReorder.mock.calls.length, 1);
    assert.deepEqual(
      onReorder.mock.calls[0][0].map((r: ComposerReferenceCard) => r.referenceId),
      ["ref_2", "ref_3", "ref_1"],
    );
  });
});
