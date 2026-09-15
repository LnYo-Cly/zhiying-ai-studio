/** @vitest-environment jsdom */

import { useEffect, useRef } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { useCanvasNavigation } from "./use-canvas-navigation";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const targetNode: WorkflowNode = {
  id: "node_target" as WorkflowNodeId,
  kind: "image",
  title: "目标节点",
  subtitle: "",
  summary: "",
  detail: "",
  tags: [],
  metrics: [],
  actions: [],
  preview: { kind: "image", assets: [] },
  box: { x: 100, y: 220, width: 320, height: 240 },
  status: "default",
  config: {},
};

const workflow: WorkflowDocument = {
  schemaVersion: 1,
  projectId: "project_1",
  title: "测试画布",
  prompt: "",
  updatedAt: "",
  nodes: [targetNode],
  edges: [],
};

function NavigationProbe({ onPan }: { onPan: (position: { x: number; y: number }) => void }) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const navigation = useCanvasNavigation({ canvasViewportRef: viewportRef, canvasZoomRef: zoomRef, canvasPanRef: panRef, setCanvasPanPosition: onPan });

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 800 });
    Object.defineProperty(viewport, "clientHeight", { configurable: true, value: 600 });
    navigation.scrollNodesIntoView(workflow, [targetNode.id]);
  }, [navigation]);

  return <div ref={viewportRef} />;
}

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("定位节点后，目标节点的屏幕 AABB 完整落在视口内", () => {
  const onPan = vi.fn();
  const requestFrame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    callback(0);
    return 0;
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(<NavigationProbe onPan={onPan} />));

  expect(onPan).toHaveBeenCalledTimes(1);
  const pan = onPan.mock.calls[0]?.[0] as { x: number; y: number };
  const screenBox = { left: targetNode.box.x + pan.x, top: targetNode.box.y + pan.y, right: targetNode.box.x + targetNode.box.width + pan.x, bottom: targetNode.box.y + targetNode.box.height + pan.y };
  expect(screenBox.left).toBeGreaterThanOrEqual(0);
  expect(screenBox.top).toBeGreaterThanOrEqual(0);
  expect(screenBox.right).toBeLessThanOrEqual(800);
  expect(screenBox.bottom).toBeLessThanOrEqual(600);
  requestFrame.mockRestore();
});
