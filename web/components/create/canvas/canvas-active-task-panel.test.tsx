/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { WorkflowDocument, WorkflowNode } from "@/lib/zhiying/workflow-model";
import { BATCH_TABLE_INTENT_EVENT } from "@/lib/zhiying/batch-table-node";
import { CanvasActiveTaskPanel } from "./canvas-active-task-panel";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  document.body.innerHTML = "";
});

function doc(nodes: WorkflowNode[]): WorkflowDocument {
  return {
    schemaVersion: 1,
    projectId: "project_1",
    title: "画布",
    prompt: "",
    updatedAt: "2026-11-20T12:00:00.000Z",
    nodes,
    edges: [],
  };
}

function activeNode(id: string, title: string, kind: WorkflowNode["kind"], status: string, progress: number): WorkflowNode {
  return {
    id: `node_${id}` as WorkflowNode["id"], kind, title, subtitle: "", summary: "", detail: "",
    tags: [], metrics: [], actions: [], preview: { kind: "image" },
    box: { x: 0, y: 0, width: 100, height: 100 }, status: "generating", config: {},
    content: { kind, status, progress, submissionId: `sub_${id}` } as WorkflowNode["content"],
  } as WorkflowNode;
}

function mount(element: React.ReactElement) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(element));
}

function panel(workflow: WorkflowDocument, extra: Partial<Parameters<typeof CanvasActiveTaskPanel>[0]> = {}) {
  return (
    <CanvasActiveTaskPanel
      workflow={workflow}
      open
      onOpenChange={() => undefined}
      onLocateNode={() => undefined}
      now={Date.parse("2026-11-20T12:02:30.000Z")}
      {...extra}
    />
  );
}

test("角标取进行中数量；面板列标题、类型、状态、进度与等待时长", () => {
  const workflow = doc([
    activeNode("a", "雨夜天台", "image", "queued", 0),
    activeNode("b", "航拍镜头", "video", "running", 42),
    { ...activeNode("c", "已完成", "image", "succeeded", 100), status: "success" },
  ]);
  mount(panel(workflow));

  expect(document.querySelector("[data-active-task-count]")?.textContent).toBe("2");
  const rows = document.querySelectorAll("[data-active-task-row]");
  expect(rows).toHaveLength(2);
  // 进行中在前、排队在后。
  expect(rows[0]?.textContent).toContain("航拍镜头");
  expect(rows[0]?.textContent).toContain("视频");
  expect(rows[0]?.textContent).toContain("生成中");
  expect(rows[0]?.textContent).toContain("42%");
  expect(rows[0]?.textContent).toContain("已等待 0秒");
  expect(rows[1]?.textContent).toContain("雨夜天台");
  expect(rows[1]?.textContent).toContain("图片");
  expect(rows[1]?.textContent).toContain("排队中");
});

test("等待时长随轮询刷新按首次观察时刻累加", () => {
  const workflow = doc([activeNode("a", "雨夜天台", "image", "running", 30)]);
  const observedAt = Date.parse("2026-11-20T12:02:30.000Z");
  mount(panel(workflow, { now: observedAt }));
  expect(document.querySelector("[data-active-task-row]")?.textContent).toContain("已等待 0秒");

  act(() => root?.render(panel(workflow, { now: observedAt + 65_000 })));
  expect(document.querySelector("[data-active-task-row]")?.textContent).toContain("已等待 1分5秒");
});

test("点击行复用既有定位回调", () => {
  const onLocateNode = vi.fn();
  mount(panel(doc([activeNode("a", "雨夜天台", "image", "running", 30)]), { onLocateNode }));

  act(() => (document.querySelector("[data-active-task-locate]") as HTMLButtonElement).click());
  expect(onLocateNode).toHaveBeenCalledWith("node_a");
});

test("取消复用既有画布取消事件（提交接口与节点状态回写都在轮询器里）", () => {
  const seen: string[] = [];
  const onCancel = (event: Event) => { seen.push((event as CustomEvent<{ nodeId?: string }>).detail?.nodeId ?? ""); };
  window.addEventListener("zhiying:canvas-cancel-generation", onCancel);
  try {
    mount(panel(doc([activeNode("a", "雨夜天台", "image", "running", 30)])));
    act(() => (document.querySelector("[data-active-task-cancel]") as HTMLButtonElement).click());
  } finally {
    window.removeEventListener("zhiying:canvas-cancel-generation", onCancel);
  }
  expect(seen).toEqual(["node_a"]);
});

function batchNode(rows: Array<{ id: string; status: string }>): WorkflowNode {
  return {
    id: "node_batch" as WorkflowNode["id"], kind: "batch-table", title: "批量出图", subtitle: "", summary: "", detail: "",
    tags: [], metrics: [], actions: [], preview: { kind: "image" },
    box: { x: 0, y: 0, width: 100, height: 100 }, status: "default", config: {},
    content: {
      kind: "batch-table",
      data: { columns: [], concurrency: 2, rows: rows.map((row) => ({ id: row.id, enabled: true, prompt: "", cells: {}, status: row.status })) },
    } as WorkflowNode["content"],
  } as WorkflowNode;
}

test("批量表运行中出现在面板，取消派发 batch-table cancel 事件", () => {
  const seen: Array<{ nodeId?: string; intent?: { type?: string } }> = [];
  const onIntent = (event: Event) => { seen.push((event as CustomEvent<{ nodeId?: string; intent?: { type?: string } }>).detail); };
  window.addEventListener(BATCH_TABLE_INTENT_EVENT, onIntent);
  try {
    mount(panel(doc([batchNode([{ id: "r1", status: "running" }, { id: "r2", status: "queued" }, { id: "r3", status: "succeeded" }])])));
    const row = document.querySelector("[data-active-task-row]");
    expect(row?.textContent).toContain("批量出图");
    expect(row?.textContent).toContain("批量表");
    expect(row?.textContent).toContain("生成中 (1/3)");
    expect(row?.textContent).toContain("33%");
    act(() => (document.querySelector("[data-active-task-cancel]") as HTMLButtonElement).click());
  } finally {
    window.removeEventListener(BATCH_TABLE_INTENT_EVENT, onIntent);
  }
  expect(seen).toEqual([{ nodeId: "node_batch", intent: { type: "cancel" } }]);
});

test("任务结束后清理计时：同一批量表重新运行时等待时长从 0 起算", () => {
  const running = doc([batchNode([{ id: "r1", status: "running" }, { id: "r2", status: "queued" }])]);
  const idle = doc([batchNode([{ id: "r1", status: "idle" }, { id: "r2", status: "idle" }])]);
  const observedAt = Date.parse("2026-11-20T12:02:30.000Z");
  mount(panel(running, { now: observedAt }));
  expect(document.querySelector("[data-active-task-row]")?.textContent).toContain("已等待 0秒");

  // 完成态：任务消失。
  act(() => root?.render(panel(idle, { now: observedAt + 65_000 })));
  expect(document.querySelectorAll("[data-active-task-row]")).toHaveLength(0);

  // 重新发起（活跃行集合与上一轮相同）：旧计时已被清理，不能用上一轮的起点。
  act(() => root?.render(panel(running, { now: observedAt + 130_000 })));
  expect(document.querySelector("[data-active-task-row]")?.textContent).toContain("已等待 0秒");
});

test("全部完成后面板显示空态且角标不显示数字", () => {
  mount(panel(doc([{ ...activeNode("done", "已完成", "image", "succeeded", 100), status: "success" }])));

  expect(document.querySelector("[data-active-task-count]")).toBeNull();
  expect(document.querySelectorAll("[data-active-task-row]")).toHaveLength(0);
  expect(document.querySelector("[data-active-task-empty]")?.textContent).toContain("当前没有进行中的生成任务");
});
