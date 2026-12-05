/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { createDefaultWorldbook } from "@/lib/zhiying/worldbook-model";
import { CanvasCommandPalette } from "./canvas-command-palette";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

let host: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
  document.body.innerHTML = "";
});

function sampleNodes() {
  let wf = createEmptyWorkflow();
  wf = addWorkflowNode(wf, "character", { x: 0, y: 0 }, { title: "主角林澈" }).workflow;
  wf = addWorkflowNode(wf, "video", { x: 300, y: 0 }, { title: "镜头 #1 试拍" }).workflow;
  return wf.nodes;
}

describe("CanvasCommandPalette", () => {
  test("toggles open on Ctrl+K keyboard shortcut", () => {
    const onOpenChange = vi.fn();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root?.render(
      <CanvasCommandPalette
        open={false}
        onOpenChange={onOpenChange}
        nodes={sampleNodes()}
        worldbookEntries={[]}
        onLocateNode={vi.fn()}
        onSelectWorldbookEntry={vi.fn()}
        onChangeView={vi.fn()}
        onToggleAgent={vi.fn()}
        onFitCanvas={vi.fn()}
        onExportWorkflow={vi.fn()}
        onOpenHistory={vi.fn()}
      />,
    ));

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
    });
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  test("renders nodes, worldbook entries, views, and dispatches selection", () => {
    const nodes = sampleNodes();
    const wb = createDefaultWorldbook("proj_1");
    const onOpenChange = vi.fn();
    const onLocateNode = vi.fn();
    const onSelectWorldbookEntry = vi.fn();
    const onInsertNode = vi.fn();

    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root?.render(
      <CanvasCommandPalette
        open
        onOpenChange={onOpenChange}
        nodes={nodes}
        worldbookEntries={wb.entries}
        onLocateNode={onLocateNode}
        onSelectWorldbookEntry={onSelectWorldbookEntry}
        onChangeView={vi.fn()}
        onToggleAgent={vi.fn()}
        onInsertNode={onInsertNode}
        onFitCanvas={vi.fn()}
        onOrganizeCanvas={vi.fn()}
        onExportWorkflow={vi.fn()}
        onImportWorkflow={vi.fn()}
        onOpenHistory={vi.fn()}
      />,
    ));

    expect(document.body.textContent).toContain("主角林澈");
    expect(document.body.textContent).toContain("示例：雨夜天台");
    expect(document.body.textContent).toContain("导入工作流（.zhiying.json）");

    const nodeItem = [...document.body.querySelectorAll<HTMLElement>('[data-slot="command-item"]')]
      .find((el) => el.textContent?.includes("主角林澈"));
    act(() => nodeItem?.click());
    expect(onLocateNode).toHaveBeenCalledWith(nodes[0].id);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  test("hides node creation and import actions in readOnly mode", () => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root?.render(
      <CanvasCommandPalette
        open
        onOpenChange={vi.fn()}
        nodes={[]}
        worldbookEntries={[]}
        readOnly
        onLocateNode={vi.fn()}
        onSelectWorldbookEntry={vi.fn()}
        onChangeView={vi.fn()}
        onToggleAgent={vi.fn()}
        onInsertNode={vi.fn()}
        onFitCanvas={vi.fn()}
        onOrganizeCanvas={vi.fn()}
        onExportWorkflow={vi.fn()}
        onImportWorkflow={vi.fn()}
        onOpenHistory={vi.fn()}
      />,
    ));

    expect(document.body.textContent).not.toContain("添加角色卡");
    expect(document.body.textContent).not.toContain("导入工作流");
    expect(document.body.textContent).toContain("导出工作流");
  });
});
