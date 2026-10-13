/** @vitest-environment jsdom */

/**
 * W0 插桩证据：节点拖拽会话中——
 * 1) pointermove 帧零 React render（DOM 直写 transform + 邻接边 + 吸附参考线）；
 * 2) pointerup 一次性 setWorkflow 提交（render 计数恰 +1）；
 * 3) 吸附生效：阈值内拖动落到对齐线，guide 元素被写入。
 */

import assert from "node:assert/strict";
import { act, createElement, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import {
  WORKFLOW_SCHEMA_VERSION,
  createNodeFromTemplate,
  type WorkflowDocument,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import type { DragDraft } from "../canvas/canvas-types";
import { useCanvasGestures } from "./use-canvas-gestures";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// jsdom 无 rAF：手动帧队列驱动 gesture flush（与真实 rAF 合帧语义一致——每 tick 只跑挂起帧）。
const rafQueue = new Map<number, FrameRequestCallback>();
let rafSeq = 0;
vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { const id = ++rafSeq; rafQueue.set(id, cb); return id; });
vi.stubGlobal("cancelAnimationFrame", (id: number) => { rafQueue.delete(id); });
function runFrames() {
  const pending = [...rafQueue.values()];
  rafQueue.clear();
  for (const cb of pending) cb(performance.now());
}

function doc(): WorkflowDocument {
  // n2 左缘 x=114：被拖 n1 从 0 起 +110 时 rawX=110,|114-110|=4 ≤ 阈值 8 → 吸附命中。
  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId: "gesture-perf",
    title: "手势插桩",
    prompt: "",
    updatedAt: new Date().toISOString(),
    nodes: [
      createNodeFromTemplate("script", { x: 0, y: 0 }, { title: "被拖节点" }, "n1" as WorkflowNodeId),
      createNodeFromTemplate("script", { x: 114, y: 0 }, { title: "对齐目标" }, "n2" as WorkflowNodeId),
    ],
    edges: [],
    textNodeSequence: 0,
  };
}

let renders = 0;
let snapshotPushes = 0;

function Harness() {
  renders += 1;
  const [workflow, setWorkflow] = useState(doc);
  const [dragDraft, setDragDraft] = useState<DragDraft | null>({
    nodeId: "n1" as WorkflowNodeId,
    title: "被拖节点",
    startClientX: 100,
    startClientY: 100,
    startX: 0,
    startY: 0,
    moved: false,
  });
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasZoomRef = useRef(1);
  const canvasPanRef = useRef({ x: 0, y: 0 });
  const gridSnapRef = useRef(false);
  const panMovedRef = useRef(false);
  const suppressCanvasClickRef = useRef(false);
  const suppressNodeClickRef = useRef(false);
  useCanvasGestures({
    workflow, setWorkflow,
    dragDraft, setDragDraft,
    multiDragDraft: null, setMultiDragDraft: () => undefined,
    marqueeDraft: null, setMarqueeDraft: () => undefined,
    onMarqueeHit: () => undefined,
    resizeDraft: null, setResizeDraft: () => undefined,
    panDraft: null, setPanDraft: () => undefined,
    canvasZoomRef, canvasPanRef, canvasViewportRef: viewportRef,
    gridSnapRef, panMovedRef,
    setCanvasPanPosition: () => undefined, applyPanFrame: () => undefined,
    pushCanvasSnapshot: () => { snapshotPushes += 1; },
    suppressCanvasClickRef, suppressNodeClickRef,
  });
  return (
    <div ref={viewportRef}>
      <div data-canvas-snap-guides>
        <div data-snap-guide-x hidden />
        <div data-snap-guide-y hidden />
      </div>
      {workflow.nodes.map((node) => (
        <div key={node.id} data-node-card data-node-id={node.id} />
      ))}
    </div>
  );
}

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];
function pointer(type: string, clientX: number, clientY: number) {
  const event = new window.Event(type, { bubbles: true });
  Object.assign(event, { clientX, clientY, button: 0, buttons: 1 });
  window.dispatchEvent(event);
}

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

test("拖拽帧零 React render + 吸附命中 + pointerup 单次提交", () => {
  renders = 0;
  snapshotPushes = 0;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(createElement(Harness)));
  hosts.push({ host, root });
  assert.equal(renders, 1, "挂载一次渲染");

  const card = host.querySelector<HTMLElement>('[data-node-id="n1"]')!;

  // 5 个移动帧：每帧 rAF flush 直写 DOM,全程不应有 React render。
  // rawX = clientX − 100;rawX=110 时 |114−110|=4 ≤ 阈值 8 → 吸附到目标左缘。
  const moves = [140, 180, 210, 212, 210];
  for (const x of moves) {
    act(() => { pointer("pointermove", x, 100); runFrames(); });
  }
  assert.equal(renders, 1, `拖拽 ${moves.length} 帧后 render 计数应仍为 1`);
  assert.equal(snapshotPushes, 1, "越过移动阈值时快照恰好压一次");

  // 吸附生效：rawX=110 吸附到目标左缘 114;guide 线元素被写入且未隐藏。
  assert.equal(card.style.transform, "translate3d(114px, 0px, 0)");
  const guideX = host.querySelector<HTMLElement>("[data-snap-guide-x]")!;
  assert.equal(guideX.hidden, false);
  assert.equal(guideX.style.left, "114px");

  // pointerup:单次 setWorkflow 提交——render 恰 +1,落点为吸附后的 114。
  act(() => pointer("pointerup", 210, 100));
  assert.equal(renders, 2, "pointerup 应恰好触发一次提交渲染");
  assert.equal(guideX.hidden, true, "提交后参考线隐藏");
});
