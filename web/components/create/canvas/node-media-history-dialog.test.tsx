/** @vitest-environment jsdom */

/** K4 节点级媒体版本历史：打开弹窗列历史、设为当前写回 urls/assetIds、空态。 */
import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { NodeMediaHistoryDialog, type NodeMediaHistoryItem } from "./node-media-history-dialog";
import { NODE_MEDIA_HISTORY_APPLY_EVENT, applyNodeMediaHistoryItem } from "../hooks/canvas-node-media-history";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNode } from "@/lib/zhiying/workflow-model";

if (typeof globalThis.ResizeObserver !== "function") {
  Object.assign(globalThis, { ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];
afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function render(node: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  hosts.push({ host, root });
  return host;
}

const ITEM: NodeMediaHistoryItem = {
  submissionId: "sub_1",
  createdAt: "2026-10-17T09:00:00Z",
  modality: "image",
  model: "model-a",
  promptSummary: "雨夜街头",
  assetIds: ["ast_1"],
  urls: ["/api/backend/api/v1/projects/p1/assets/ast_1/files/f1/content?expires=1&signature=s"],
};

function item(overrides: Partial<NodeMediaHistoryItem> = {}): NodeMediaHistoryItem {
  return { ...ITEM, ...overrides };
}

async function mount(items: NodeMediaHistoryItem[]) {
  const onOpenChange = vi.fn();
  const host = render(<NodeMediaHistoryDialog
    projectId="p1"
    nodeId="node-1"
    open
    onOpenChange={onOpenChange}
    io={{ list: async () => items }}
  />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  return { host, onOpenChange };
}

test("打开弹窗按时间倒序列出本节点历史（缩略图/时间/模型/提示词摘要）", async () => {
  await mount([
    item({ submissionId: "sub_1", promptSummary: "第一版" }),
    item({ submissionId: "sub_2", promptSummary: "第二版", assetIds: ["ast_2"], urls: ["/api/backend/a2"] }),
  ]);
  const dialog = document.querySelector("[data-node-media-history]");
  assert.ok(dialog, "应渲染版本历史弹窗");
  const rows = dialog!.querySelectorAll("[data-history-item]");
  assert.equal(rows.length, 2);
  assert.ok(dialog!.textContent?.includes("model-a"), "应显示模型");
  assert.ok(dialog!.textContent?.includes("第一版"), "应显示提示词摘要");
  assert.ok(dialog!.querySelector("img[alt='历史版本预览']"), "图片历史应渲染缩略图");
});

test("没有历史时显示空态", async () => {
  await mount([]);
  const dialog = document.querySelector("[data-node-media-history]")!;
  assert.ok(dialog.textContent?.includes("暂无"), "空态文案");
  assert.equal(dialog.querySelectorAll("[data-history-item]").length, 0);
});

test("设为当前派发写回事件，携带 urls/assetIds", async () => {
  await mount([item()]);
  const seen: CustomEvent[] = [];
  const listener = (event: Event) => seen.push(event as CustomEvent);
  window.addEventListener(NODE_MEDIA_HISTORY_APPLY_EVENT, listener);
  const button = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("设为当前")) as HTMLButtonElement;
  assert.ok(button, "应有「设为当前」");
  act(() => { button.click(); });
  window.removeEventListener(NODE_MEDIA_HISTORY_APPLY_EVENT, listener);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].detail, {
    nodeId: "node-1",
    modality: "image",
    assetIds: ["ast_1"],
    urls: [ITEM.urls[0]],
  });
});

test("写回监听器把历史 urls/assetIds 落到节点并留一次撤销快照", () => {
  const base = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  let workflow: WorkflowDocument = { ...base.workflow, projectId: "p1" };
  const nodeId = base.nodeId!;
  const pushCanvasSnapshot = vi.fn();
  const setBanner = vi.fn();
  const off = applyNodeMediaHistoryItem({
    setWorkflow: (updater) => { workflow = typeof updater === "function" ? updater(workflow) : updater; },
    pushCanvasSnapshot,
    setBanner,
  });
  window.dispatchEvent(new CustomEvent(NODE_MEDIA_HISTORY_APPLY_EVENT, {
    detail: { nodeId, modality: "image", assetIds: ["ast_1"], urls: [ITEM.urls[0]] },
  }));
  off();
  const node: WorkflowNode = workflow.nodes.find((n) => n.id === nodeId)!;
  assert.equal(node.content?.kind, "image");
  assert.deepEqual((node.content as { assetIds?: string[] }).assetIds, ["ast_1"], "assetIds 写回");
  const content = node.content as { url?: string; urls?: unknown };
  assert.equal(content.url, ITEM.urls[0], "urls 写回主图地址");
  assert.equal(pushCanvasSnapshot.mock.calls.length, 1, "走既有撤销快照");
  assert.ok(setBanner.mock.calls.length >= 1, "写回提示");
});
