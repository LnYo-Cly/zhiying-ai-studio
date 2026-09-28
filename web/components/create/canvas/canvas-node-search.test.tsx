/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, getWorkflowNode, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { CanvasNodeSearch, matchCanvasNodes } from "./canvas-node-search";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

// jsdom 无 scrollIntoView；cmdk 选中项滚动依赖它。
Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: () => undefined });

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("G5：matchCanvasNodes 命中标题 / content.prompt / 文本 body", () => {
  const nodes = [
    makeNode("text", { title: "雨夜天台", content: { kind: "text", body: "独白第一段" } }),
    makeNode("image", { title: "分镜图", content: { kind: "image", prompt: "霓虹雨夜" } }),
    makeNode("video", { title: "成片", content: { kind: "video", prompt: "日出航拍" } }),
  ];
  expect(matchCanvasNodes(nodes, "雨夜").map((n) => n.title)).toEqual(["雨夜天台", "分镜图"]);
  expect(matchCanvasNodes(nodes, "独白")).toHaveLength(1);
  expect(matchCanvasNodes(nodes, "航拍")).toHaveLength(1);
  expect(matchCanvasNodes(nodes, "不存在")).toHaveLength(0);
  expect(matchCanvasNodes(nodes, "  ")).toHaveLength(3);
});

test("G5：Ctrl+F 打开浮层 → 过滤 → Enter 定位 → Esc 关闭", async () => {
  const nodeA = makeNode("text", { title: "雨夜天台", content: { kind: "text", body: "独白第一段" } });
  const nodeB = makeNode("image", { title: "分镜图", content: { kind: "image", prompt: "霓虹雨夜" } });
  const nodeC = makeNode("video", { title: "成片" });
  const onLocate = vi.fn();
  mount(<CanvasNodeSearch nodes={[nodeA, nodeB, nodeC]} onLocate={onLocate} />);

  expect(host?.querySelector("[data-slot='command-input']")).toBeNull();

  const openEvent = new KeyboardEvent("keydown", { key: "f", ctrlKey: true, cancelable: true });
  act(() => {
    window.dispatchEvent(openEvent);
  });
  expect(openEvent.defaultPrevented).toBe(true);

  const input = host?.querySelector<HTMLInputElement>("[data-slot='command-input']");
  expect(input).toBeTruthy();
  // 打开即全量列表。
  expect(host?.querySelectorAll("[data-slot='command-item']")).toHaveLength(3);

  typeQuery(input!, "独白");
  const items = host?.querySelectorAll("[data-slot='command-item']");
  expect(items).toHaveLength(1);
  expect(items?.[0]?.textContent).toContain("雨夜天台");

  // Enter 定位 cmdk 当前选中项（唯一匹配即首项）。
  await act(async () => {
    input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await flush();
  });
  expect(onLocate).toHaveBeenCalledWith(nodeA.id);
  expect(host?.querySelector("[data-slot='command-input']")).toBeNull();
});

test("G5：Cmd+F（metaKey）同样触发；Esc 关闭", async () => {
  mount(<CanvasNodeSearch nodes={[makeNode("text", { title: "甲" })]} onLocate={vi.fn()} />);
  const metaEvent = new KeyboardEvent("keydown", { key: "f", metaKey: true, cancelable: true });
  act(() => {
    window.dispatchEvent(metaEvent);
  });
  expect(metaEvent.defaultPrevented).toBe(true);
  const input = host?.querySelector<HTMLInputElement>("[data-slot='command-input']");
  expect(input).toBeTruthy();
  await act(async () => {
    input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await flush();
  });
  expect(host?.querySelector("[data-slot='command-input']")).toBeNull();
});

function makeNode(kind: string, overrides: Partial<WorkflowNode> = {}): WorkflowNode {
  const inserted = addWorkflowNode(createEmptyWorkflow(), kind as Parameters<typeof addWorkflowNode>[1], { x: 0, y: 0 });
  return { ...getWorkflowNode(inserted.workflow, inserted.nodeId!)!, ...overrides };
}

function mount(element: React.ReactElement) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(element));
}

function typeQuery(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}
