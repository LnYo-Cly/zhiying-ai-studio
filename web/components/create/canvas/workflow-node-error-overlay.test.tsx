/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { WorkflowNodeErrorOverlay } from "./workflow-node-error-overlay";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe("WorkflowNodeErrorOverlay", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  test("renders the upstream reason and falls back when it is blank", () => {
    act(() => root.render(<WorkflowNodeErrorOverlay nodeId={"node_error"} errorDetails="额度不足" />));
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("额度不足");
    // D：错误态是右上角标 + 底部一行，不允许出现整卡覆盖层。
    expect(host.querySelector('[data-node-error-strip]')).toBeTruthy();
    expect(host.querySelector(".inset-0")).toBeNull();

    act(() => root.render(<WorkflowNodeErrorOverlay nodeId={"node_error"} errorDetails="  " />));
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("生成失败");
  });

  test("dispatches direct and edit retry actions without bubbling pointer or mouse events", () => {
    const bubbled = vi.fn();
    const events: Array<{ nodeId: string; mode: string }> = [];
    const onRetry = (event: Event) => events.push((event as CustomEvent<{ nodeId: string; mode: string }>).detail);
    window.addEventListener("zhiying:canvas-retry-generation", onRetry);
    act(() => root.render(
      <div onClick={bubbled} onMouseDown={bubbled} onPointerDown={bubbled}>
        <WorkflowNodeErrorOverlay nodeId={"node_error"} />
      </div>,
    ));

    const direct = host.querySelector<HTMLButtonElement>('[aria-label="直接重试生成"]')!;
    const edit = host.querySelector<HTMLButtonElement>('[aria-label="编辑参数后重试"]')!;
    act(() => {
      direct.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      direct.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      direct.click();
      edit.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      edit.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      edit.click();
    });

    expect(events).toEqual([
      { nodeId: "node_error", mode: "direct" },
      { nodeId: "node_error", mode: "edit" },
    ]);
    expect(bubbled).not.toHaveBeenCalled();
    window.removeEventListener("zhiying:canvas-retry-generation", onRetry);
  });
});
