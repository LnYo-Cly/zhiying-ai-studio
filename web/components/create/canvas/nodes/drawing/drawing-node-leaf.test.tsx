/** @vitest-environment jsdom */

/**
 * 绘图卡面点击行为：空态与内容态点卡都直接开编辑器（不分态）。
 * 内容态整区可点（预览按钮全覆盖 + 底部条 pointer-events-none，
 * 「再次编辑」键保留）。tldraw 本体 mock 掉；编辑器经 next/dynamic 懒加载，
 * 断言等待动态边界解析后编辑器弹层（保存键）真实挂载。
 */

import assert from "node:assert/strict";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowNode } from "@/lib/zhiying/workflow-model";

vi.mock("tldraw", () => ({
  createTLStore: () => ({ mocked: true }),
  loadSnapshot: () => {},
  getSnapshot: () => ({ document: { store: {} }, session: {} }),
  Tldraw: ({ onMount }: { onMount: (editor: unknown) => void }) => {
    useEffect(() => { onMount({ setCurrentTool: () => {} }); }, [onMount]);
    return null;
  },
}));

const { DrawingNodeLeaf } = await import("./drawing-node-leaf");

if (typeof globalThis.ResizeObserver !== "function") {
  Object.assign(globalThis, { ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

function render(node: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  hosts.push({ host, root });
  return host;
}

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  document.body.innerHTML = "";
});

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

/** 等动态边界（next/dynamic）解析并挂载编辑器弹层；loading 壳没有「保存」键。 */
async function waitForEditor(): Promise<void> {
  // 按时长等：满载时 chunk 转换远超固定 tick 数。
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const save = [...document.querySelectorAll("[role='dialog'] button")].find((button) =>
      (button.textContent ?? "").includes("保存"),
    );
    if (save) return;
    await flush();
  }
  assert.fail("编辑器动态边界应解析并挂载「保存」键");
}

function makeDrawingNode(data: unknown): WorkflowNode {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "drawing", { x: 0, y: 0 }).workflow;
  const node = workflow.nodes.at(-1)!;
  return { ...node, content: { kind: "drawing", data } as WorkflowNode["content"] };
}

const noop = () => {};

test("内容态：点预览区直接开编辑器", async () => {
  const host = render(
    <DrawingNodeLeaf
      node={makeDrawingNode({ shapeCount: 2, pageCount: 1, previewUrl: "data:image/png;base64,xx" })}
      onTryAction={noop}
    />,
  );
  await flush();
  assert.ok(host.querySelector("[data-drawing-content]"), "应渲染内容态");
  const preview = host.querySelector<HTMLButtonElement>("[data-drawing-content] > button");
  assert.ok(preview, "预览区应是全覆盖按钮");
  act(() => { preview.click(); });
  await flush();
  await waitForEditor();
});

test("内容态：底部条不拦截点击，「再次编辑」键保留", async () => {
  const host = render(
    <DrawingNodeLeaf node={makeDrawingNode({ shapeCount: 1, pageCount: 1 })} onTryAction={noop} />,
  );
  await flush();
  const again = [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes("再次编辑"));
  assert.ok(again, "应保留「再次编辑」键");
  act(() => { (again as HTMLButtonElement).click(); });
  await flush();
  await waitForEditor();
});

test("空态：点卡开编辑器（既有行为回归）", async () => {
  const host = render(
    <DrawingNodeLeaf node={makeDrawingNode({ shapeCount: 0, pageCount: 0 })} onTryAction={noop} />,
  );
  await flush();
  const empty = host.querySelector<HTMLButtonElement>("[data-drawing-empty]");
  assert.ok(empty, "应渲染空态按钮");
  act(() => { empty.click(); });
  await flush();
  await waitForEditor();
});

test("失败态：使用语义错误色图标与 role=alert 提示", async () => {
  const broken = { ...makeDrawingNode({ shapeCount: 0, pageCount: 0 }), status: "error" as const, errorDetails: "快照损坏" };
  const host = render(<DrawingNodeLeaf node={broken} onTryAction={noop} />);
  await flush();
  const errRoot = host.querySelector("[data-drawing-error]");
  assert.ok(errRoot, "应渲染失败态");
  assert.ok(errRoot.querySelector("span")?.classList.contains("text-accent-danger"), "失败态图标应使用语义错误色");
  const alert = errRoot.querySelector('[role="alert"]');
  assert.equal(alert?.textContent, "快照损坏");
});
