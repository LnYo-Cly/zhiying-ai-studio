/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { createEmptyWorkflow, getWorkflowNode, getWorkflowNodeTemplate } from "@/lib/zhiying/workflow-model";
import type { HistorySnapshotNode } from "@/lib/zhiying/workspace-history-api";
import { isRestorableHistoryNode, restoreHistoryNodeToCanvas } from "./canvas-history-restore";
import { WorkspaceHistoryDialog } from "./workspace-history-dialog";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.unstubAllGlobals();
});

test("G4：历史节点回画布——克隆为新 id、保留标题/内容、落在视口中心", () => {
  const workflow = createEmptyWorkflow();
  const node = snapNode({
    id: "node_hist_text",
    kind: "text",
    title: "雨夜独白",
    content: { kind: "text", body: "雨夜里他说……" },
  });
  const center = { x: 520, y: 280 };
  const result = restoreHistoryNodeToCanvas(workflow, node, center);

  expect(result).not.toBeNull();
  const restored = getWorkflowNode(result!.workflow, result!.nodeId);
  expect(restored).toBeTruthy();
  expect(restored!.id).not.toBe(node.id);
  expect(restored!.title).toBe("雨夜独白");
  expect(restored!.content).toMatchObject({ kind: "text", body: "雨夜里他说……" });
  // box 居中于视口中心（空画布无碰撞，不走阶梯错位）。
  const template = getWorkflowNodeTemplate("text")!;
  expect(restored!.box.x).toBeCloseTo(center.x - template.box.width / 2, 3);
  expect(restored!.box.y).toBeCloseTo(center.y - template.box.height / 2, 3);
  // 原工作流不被原地改写。
  expect(workflow.nodes.some((n) => n.id === result!.nodeId)).toBe(false);
});

test("G4：快照中的 generating 死状态归位为 default", () => {
  const workflow = createEmptyWorkflow();
  const node = snapNode({ kind: "image", title: "分镜图", status: "generating" });
  const result = restoreHistoryNodeToCanvas(workflow, node, { x: 520, y: 280 });
  expect(result).not.toBeNull();
  expect(getWorkflowNode(result!.workflow, result!.nodeId)!.status).toBe("default");
});

test("G4：start/end 系统锚点与未知 kind 不可回画布", () => {
  const workflow = createEmptyWorkflow();
  expect(isRestorableHistoryNode(snapNode({ kind: "start" }))).toBe(false);
  expect(isRestorableHistoryNode(snapNode({ kind: "end" }))).toBe(false);
  expect(isRestorableHistoryNode(snapNode({ kind: "hologram" }))).toBe(false);
  expect(restoreHistoryNodeToCanvas(workflow, snapNode({ kind: "hologram" }), { x: 0, y: 0 })).toBeNull();
});

test("G4：历史面板「回画布」按钮把快照节点交给 onRestoreNode", async () => {
  const node = snapNode({ id: "node_hist_1", kind: "text", title: "旧版本白描" });
  const onRestoreNode = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    const path = new URL(input instanceof Request ? input.url : input.toString(), window.location.origin).pathname;
    if (path.endsWith("/workspace/history/3")) {
      return json({ seq: 3, revision: 2, nodeCount: 1, workflow: { title: "旧画布", nodes: [node] } });
    }
    if (path.endsWith("/workspace/history")) {
      return json({ entries: [{ seq: 3, actorId: "u_actor", summary: "编辑节点" }] });
    }
    return json({ error: { code: "not_found", message: "nf", retryable: false, requestId: "r" } }, 404);
  }));

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(<WorkspaceHistoryDialog projectId="prj_x" open onOpenChange={() => {}} onRestoreNode={onRestoreNode} />);
    await flush();
  });
  await wait(30);

  // Dialog portal 到 body；先点时间点重建快照。
  const entry = document.querySelector<HTMLButtonElement>("[data-history-seq='3']");
  expect(entry).toBeTruthy();
  await act(async () => {
    entry?.click();
    await flush();
  });
  await wait(30);

  const restore = Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "回画布");
  expect(restore).toBeTruthy();
  await act(async () => {
    restore?.click();
    await flush();
  });
  expect(onRestoreNode).toHaveBeenCalledWith(node);
});

function snapNode(partial: Partial<HistorySnapshotNode> & { kind: string }): HistorySnapshotNode {
  return {
    id: "node_hist_default",
    title: "历史节点",
    subtitle: "",
    summary: "",
    detail: "",
    tags: [],
    metrics: [],
    actions: [],
    preview: { kind: "text", text: "" },
    box: { x: 0, y: 0, width: 200, height: 100 },
    status: "default",
    config: {},
    ...partial,
  };
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}

async function wait(milliseconds: number) {
  await act(async () => {
    await new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    await flush();
  });
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}
