/** @vitest-environment jsdom */

import { act, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { useCanvasViewport } from "./use-canvas-viewport";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
  vi.useRealTimers();
});

function makeConnectedWorkflow() {
  let workflow = createEmptyWorkflow();
  // 两节点同位相连：整理必然改坐标，保证 organizeConfirm 一定弹出。
  const source = addWorkflowNode(workflow, "text", { x: 120, y: 120 });
  workflow = source.workflow;
  const target = addWorkflowNode(workflow, "image", { x: 120, y: 120 });
  workflow = target.workflow;
  const connected = connectWorkflowNodes(workflow, source.nodeId!, target.nodeId!);
  return { workflow: connected.workflow, sourceId: source.nodeId!, targetId: target.nodeId! };
}

function mountViewport(initialWorkflow: WorkflowDocument) {
  let current: ReturnType<typeof useCanvasViewport> | null = null;
  let latestWorkflow = initialWorkflow;
  let setWorkflowExternal: Dispatch<SetStateAction<WorkflowDocument>> | null = null;
  const pushCanvasSnapshot = vi.fn();

  function Harness() {
    const [workflow, setWorkflow] = useState(initialWorkflow);
    latestWorkflow = workflow;
    setWorkflowExternal = setWorkflow;
    current = useCanvasViewport({ workflow, gridSnap: false, setWorkflow, onPushSnapshot: pushCanvasSnapshot });
    return null;
  }

  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness />));

  return {
    viewport: () => current!,
    workflow: () => latestWorkflow,
    setWorkflow: (value: SetStateAction<WorkflowDocument>) => act(() => setWorkflowExternal!(value)),
    pushCanvasSnapshot,
  };
}

function boxesOf(workflow: WorkflowDocument) {
  return new Map(workflow.nodes.map((node) => [node.id, node.box] as const));
}

test("整理画布后弹确认条，「还原」精确回到整理前坐标", () => {
  const fixture = makeConnectedWorkflow();
  const before = boxesOf(fixture.workflow);
  const env = mountViewport(fixture.workflow);

  act(() => env.viewport().organizeCanvas());
  expect(env.viewport().organizeConfirm).not.toBeNull();
  expect(env.pushCanvasSnapshot).toHaveBeenCalledTimes(1);
  // 整理确实移动了节点——否则本测试对还原的断言没有意义。
  const organized = boxesOf(env.workflow());
  expect([...organized.entries()].some(([id, box]) => {
    const previous = before.get(id)!;
    return previous.x !== box.x || previous.y !== box.y;
  })).toBe(true);

  act(() => env.viewport().restoreOrganizedLayout());
  expect(env.viewport().organizeConfirm).toBeNull();
  expect(env.pushCanvasSnapshot).toHaveBeenCalledTimes(2);
  for (const node of env.workflow().nodes) {
    expect(node.box).toEqual(before.get(node.id));
  }
});

test("「还原」只回填整理前坐标，整理后新增的节点不受影响", () => {
  const fixture = makeConnectedWorkflow();
  const before = boxesOf(fixture.workflow);
  const env = mountViewport(fixture.workflow);

  act(() => env.viewport().organizeCanvas());
  // 确认窗口内用户新增了节点：还原不得把它删掉或移走。
  const added = addWorkflowNode(env.workflow(), "audio", { x: 9999, y: 9999 });
  env.setWorkflow(added.workflow);
  const addedBox = added.workflow.nodes.find((node) => node.id === added.nodeId)!.box;

  act(() => env.viewport().restoreOrganizedLayout());
  const ids = env.workflow().nodes.map((node) => node.id);
  expect(ids).toContain(added.nodeId);
  for (const node of env.workflow().nodes) {
    if (node.id === added.nodeId) expect(node.box).toEqual(addedBox);
    else expect(node.box).toEqual(before.get(node.id));
  }
});

test("「保留」关闭确认条且保留整理结果", () => {
  const fixture = makeConnectedWorkflow();
  const env = mountViewport(fixture.workflow);

  act(() => env.viewport().organizeCanvas());
  const organized = boxesOf(env.workflow());
  act(() => env.viewport().dismissOrganizeConfirm());

  expect(env.viewport().organizeConfirm).toBeNull();
  expect(env.pushCanvasSnapshot).toHaveBeenCalledTimes(1); // 保留不是一次新编辑
  for (const node of env.workflow().nodes) {
    expect(node.box).toEqual(organized.get(node.id));
  }
});

test("确认条 10s 无操作默认保留（不回滚布局）", () => {
  vi.useFakeTimers();
  const fixture = makeConnectedWorkflow();
  const env = mountViewport(fixture.workflow);

  act(() => env.viewport().organizeCanvas());
  const organized = boxesOf(env.workflow());
  expect(env.viewport().organizeConfirm).not.toBeNull();

  act(() => { vi.advanceTimersByTime(10_000); });
  expect(env.viewport().organizeConfirm).toBeNull();
  for (const node of env.workflow().nodes) {
    expect(node.box).toEqual(organized.get(node.id));
  }
});

test("确认条打开时再次整理，还原回到第二次整理前的坐标", () => {
  const fixture = makeConnectedWorkflow();
  const env = mountViewport(fixture.workflow);

  act(() => env.viewport().organizeCanvas());
  const firstOrganized = boxesOf(env.workflow());
  // 确认窗口内手动挪动一个节点再整理——待还原快照应指向第二次整理前。
  const moved = { x: 321, y: 654 };
  env.setWorkflow((current) => ({
    ...current,
    nodes: current.nodes.map((node) => node.id === fixture.targetId ? { ...node, box: { ...node.box, ...moved } } : node),
  }));
  act(() => env.viewport().organizeCanvas());
  expect(env.viewport().organizeConfirm).not.toBeNull();

  act(() => env.viewport().restoreOrganizedLayout());
  for (const node of env.workflow().nodes) {
    if (node.id === fixture.targetId) {
      expect(node.box.x).toBe(moved.x);
      expect(node.box.y).toBe(moved.y);
    } else {
      expect(node.box).toEqual(firstOrganized.get(node.id));
    }
  }
});

test("整理结果无变化时不弹确认条", () => {
  const fixture = makeConnectedWorkflow();
  const env = mountViewport(fixture.workflow);

  // 先整理一次再删除全部可见节点：空画布整理是 no-op。
  act(() => env.viewport().organizeCanvas());
  act(() => env.viewport().dismissOrganizeConfirm());
  const hiddenNodes = new Set<WorkflowNodeId>(env.workflow().nodes.map((node) => node.id));
  env.setWorkflow((current) => ({
    ...current,
    nodes: current.nodes.map((node) => hiddenNodes.has(node.id) ? { ...node, visible: false } : node),
  }));
  const before = env.workflow();
  act(() => env.viewport().organizeCanvas());
  expect(env.workflow()).toBe(before);
  expect(env.viewport().organizeConfirm).toBeNull();
});

// ---- fitCanvas(选中 id 数组)（Ctrl/Cmd+3 适配选中的落点语义；按键侧在 use-canvas-keyboard） ----

const VIEWPORT_RECT = { x: 0, y: 0, left: 0, top: 0, width: 1000, height: 800, right: 1000, bottom: 800, toJSON: () => ({}) } as DOMRect;

function makeSpreadWorkflow() {
  let workflow = createEmptyWorkflow();
  const a = addWorkflowNode(workflow, "text", { x: 0, y: 0 });
  workflow = a.workflow;
  const b = addWorkflowNode(workflow, "image", { x: 4000, y: 0 });
  return { workflow: b.workflow, aId: a.nodeId!, bId: b.nodeId! };
}

/** 挂一个真实视口元素并 stub 几何：fitCanvas 走 viewportRect() → getBoundingClientRect 回退。 */
function attachViewportDom(env: ReturnType<typeof mountViewport>) {
  const viewportEl = document.createElement("div");
  viewportEl.setAttribute("data-canvas-viewport", "");
  document.body.append(viewportEl);
  vi.spyOn(viewportEl, "getBoundingClientRect").mockReturnValue(VIEWPORT_RECT);
  env.viewport().canvasViewportRef.current = viewportEl;
  return viewportEl;
}

function flushViewFrame(frame: FrameRequestCallback | null) {
  act(() => { frame?.(performance.now() + 400); });
}

function expectedFit(env: ReturnType<typeof mountViewport>, nodeIds: WorkflowNodeId[]) {
  const boxes = env.workflow().nodes.filter((node) => nodeIds.includes(node.id)).map((node) => node.box);
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  const zoom = Math.min(Math.max(Math.min((1000 - 192) / Math.max(1, right - left), (800 - 192) / Math.max(1, bottom - top)), 0.1), 8);
  return { zoom, panX: 500 - ((left + right) / 2) * zoom, panY: 400 - ((top + bottom) / 2) * zoom };
}

test("fitCanvas(id 数组)：只按这些节点的包围盒取景", () => {
  const fixture = makeSpreadWorkflow();
  const env = mountViewport(fixture.workflow);
  let frameCb: FrameRequestCallback | null = null;
  const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frameCb = cb; return 1; });
  const viewportEl = attachViewportDom(env);
  try {
    act(() => env.viewport().fitCanvas([fixture.aId]));
    flushViewFrame(frameCb);
    const want = expectedFit(env, [fixture.aId]);
    expect(env.viewport().canvasZoom).toBeCloseTo(want.zoom, 4);
    expect(env.viewport().canvasPan.x).toBeCloseTo(want.panX, 4);
    expect(env.viewport().canvasPan.y).toBeCloseTo(want.panY, 4);
    // 与「适配全部」显式区分：后者中心会落在两节点中点（x≈2000+）。
    const all = expectedFit(env, [fixture.aId, fixture.bId]);
    expect(env.viewport().canvasPan.x).not.toBeCloseTo(all.panX, 4);
  } finally {
    viewportEl.remove();
    rafSpy.mockRestore();
  }
});

test("fitCanvas(省略参数) 仍适配全部可见节点", () => {
  const fixture = makeSpreadWorkflow();
  const env = mountViewport(fixture.workflow);
  let frameCb: FrameRequestCallback | null = null;
  const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frameCb = cb; return 1; });
  const viewportEl = attachViewportDom(env);
  try {
    act(() => env.viewport().fitCanvas());
    flushViewFrame(frameCb);
    const want = expectedFit(env, [fixture.aId, fixture.bId]);
    expect(env.viewport().canvasZoom).toBeCloseTo(want.zoom, 4);
    expect(env.viewport().canvasPan.x).toBeCloseTo(want.panX, 4);
  } finally {
    viewportEl.remove();
    rafSpy.mockRestore();
  }
});
