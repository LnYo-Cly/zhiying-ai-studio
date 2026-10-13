/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowNode, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { CanvasNodeHeadBar, NODE_HEADBAR_ACTION_EVENT } from "./canvas-node-head-bar";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const noop = () => {};
let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

function makeNode(kind: WorkflowNodeKind, overrides: Partial<WorkflowNode> = {}): WorkflowNode {
  const workflow = addWorkflowNode(createEmptyWorkflow(), kind, { x: 100, y: 200 }).workflow;
  return { ...workflow.nodes.at(-1)!, ...overrides };
}

function renderBar(node: WorkflowNode, opts?: { flipped?: boolean; editing?: boolean }) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(
    <CanvasNodeHeadBar
      node={node}
      flipped={opts?.flipped ?? false}
      editing={opts?.editing ?? false}
      onKeep={noop}
      onLeave={noop}
    />,
  ));
  return host!;
}

test("有内容图片节点：锚在顶边中点，渲染媒体条", () => {
  const node = makeNode("image", { status: "success", preview: { kind: "image", assets: ["https://x/y.png"] } });
  const el = renderBar(node);
  const anchor = el.querySelector("[data-node-headbar]") as HTMLElement;
  expect(anchor).not.toBeNull();
  expect(anchor.style.left).toBe(`${node.box.x + node.box.width / 2}px`);
  expect(anchor.style.top).toBe(`${node.box.y}px`);
  expect(anchor.getAttribute("data-node-id")).toBe(node.id);
  expect(anchor.querySelector('[aria-label="图片内容工具条"]')).not.toBeNull();
});

test("有文本节点渲染下载钮；空文本/编辑中不渲染", () => {
  const full = makeNode("text", { content: { kind: "text", body: "hello" } });
  expect(renderBar(full).querySelector('[aria-label="下载内容"]')).not.toBeNull();

  const empty = makeNode("text");
  const host2 = renderBar(empty);
  expect(host2.querySelector("[data-node-headbar]")).toBeNull();

  const editingHost = document.createElement("div");
  document.body.append(editingHost);
  const root2 = createRoot(editingHost);
  act(() => root2.render(
    <CanvasNodeHeadBar node={full} flipped={false} editing onKeep={noop} onLeave={noop} />,
  ));
  expect(editingHost.querySelector("[data-node-headbar]")).toBeNull();
  act(() => root2.unmount());
  editingHost.remove();
});

test("生成中不渲染媒体条", () => {
  const node = makeNode("image", { status: "generating", preview: { kind: "image", assets: ["https://x/y.png"] } });
  expect(renderBar(node).querySelector("[data-node-headbar]")).toBeNull();
});

test("flipped 挂 data-headbar-below", () => {
  const node = makeNode("image", { status: "success", preview: { kind: "image", assets: ["https://x/y.png"] } });
  const anchor = renderBar(node, { flipped: true }).querySelector("[data-node-headbar]")!;
  expect(anchor.hasAttribute("data-headbar-below")).toBe(true);
});

test("文本条放大编辑钮发出 text-expand", () => {
  const node = makeNode("text", { content: { kind: "text", body: "hello" } });
  const seen: Array<{ nodeId: string; action: string }> = [];
  const onEvent = (event: Event) => seen.push((event as CustomEvent).detail);
  window.addEventListener(NODE_HEADBAR_ACTION_EVENT, onEvent);
  try {
    const el = renderBar(node);
    const btn = el.querySelector('[aria-label="放大编辑"]') as HTMLButtonElement;
    expect(btn).not.toBeNull();
    act(() => btn.click());
    expect(seen).toEqual([{ nodeId: node.id, action: "text-expand" }]);
  } finally {
    window.removeEventListener(NODE_HEADBAR_ACTION_EVENT, onEvent);
  }
});

test("点击动作经 window 事件发出(nodeId, action)", () => {
  const node = makeNode("image", { status: "success", preview: { kind: "image", assets: ["https://x/y.png"] } });
  const seen: Array<{ nodeId: string; action: string }> = [];
  const onEvent = (event: Event) => seen.push((event as CustomEvent).detail);
  window.addEventListener(NODE_HEADBAR_ACTION_EVENT, onEvent);
  try {
    const el = renderBar(node);
    const btn = el.querySelector('[aria-label="下载"]') as HTMLButtonElement;
    act(() => btn.click());
    expect(seen).toEqual([{ nodeId: node.id, action: "download" }]);
  } finally {
    window.removeEventListener(NODE_HEADBAR_ACTION_EVENT, onEvent);
  }
});

test("onKeep/onLeave 随指针进出条体调用", () => {
  const node = makeNode("image", { status: "success", preview: { kind: "image", assets: ["https://x/y.png"] } });
  const onKeep = vi.fn();
  const onLeave = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(
    <CanvasNodeHeadBar node={node} flipped={false} editing={false} onKeep={onKeep} onLeave={onLeave} />,
  ));
  const anchor = host.querySelector("[data-node-headbar]")!;
  act(() => anchor.dispatchEvent(new Event("pointerover", { bubbles: true })));
  expect(onKeep).toHaveBeenCalledTimes(1);
  act(() => anchor.dispatchEvent(new Event("pointerout", { bubbles: true })));
  expect(onLeave).toHaveBeenCalledTimes(1);
});
