/** @vitest-environment jsdom */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import {
  canvasCursorClassName,
  canvasModeClassName,
  emitReferencePickMode,
  refPickableState,
  useCanvasModes,
} from "./use-canvas-modes";
import { WorkflowNodeCard } from "./workflow-node-card";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
});

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(node));
  return container;
}

// ── I2 光标分工表（LibTV §9）：select=SVG 箭头 class；手型/Space=grab；拖中=grabbing ──
test("cursor class map follows the surface table", () => {
  expect(canvasCursorClassName({ moveToolActive: false, spaceHeld: false, panning: false })).toBe("canvas-cursor-arrow");
  expect(canvasCursorClassName({ moveToolActive: true, spaceHeld: false, panning: false })).toBe("cursor-grab active:cursor-grabbing");
  expect(canvasCursorClassName({ moveToolActive: false, spaceHeld: true, panning: false })).toBe("cursor-grab active:cursor-grabbing");
  expect(canvasCursorClassName({ moveToolActive: false, spaceHeld: false, panning: true })).toBe("cursor-grabbing");
  expect(canvasCursorClassName({ moveToolActive: true, spaceHeld: true, panning: true })).toBe("cursor-grabbing");
});

// ── I3 模式 class 拼装（含 capture/focus 预留槽）──
test("mode class assembly covers pick/alt-copy and the reserved slots", () => {
  expect(canvasModeClassName({})).toBe("");
  expect(canvasModeClassName({ referencePick: true })).toBe("mode-reference-pick");
  expect(canvasModeClassName({ altCopy: true })).toBe("mode-alt-copy");
  expect(canvasModeClassName({ capture: true, focus: true })).toBe("mode-capture mode-focus");
  expect(canvasModeClassName({ referencePick: true, altCopy: true })).toBe("mode-reference-pick mode-alt-copy");
});

// ── data-ref-pickable 三态：宿主=0 / 已连=connected / 其余=1 ──
test("refPickableState maps host/connected/other", () => {
  const connected = new Set<string>(["node_b"]);
  expect(refPickableState("node_a" as WorkflowNodeId, "node_a" as WorkflowNodeId, connected)).toBe("0");
  expect(refPickableState("node_b" as WorkflowNodeId, "node_a" as WorkflowNodeId, connected)).toBe("connected");
  expect(refPickableState("node_c" as WorkflowNodeId, "node_a" as WorkflowNodeId, connected)).toBe("1");
});

// ── hook：reference-pick 事件镜像 + duplicate draft → mode-alt-copy ──
test("useCanvasModes mirrors the pick event and duplicate drafts into mode classes", () => {
  function Harness() {
    const { modeClassName, cursorClassName } = useCanvasModes({
      moveToolActive: false,
      panDraft: null,
      dragDraft: { nodeId: "node_x" as WorkflowNodeId, title: "t", startClientX: 0, startClientY: 0, startX: 0, startY: 0, moved: false, duplicate: true },
      multiDragDraft: null,
    });
    return <output data-mode={modeClassName} data-cursor={cursorClassName} />;
  }
  const host = render(<Harness />);
  const out = host.querySelector("output")!;
  expect(out.dataset.cursor).toBe("canvas-cursor-arrow");
  expect(out.dataset.mode).toBe("mode-alt-copy");

  act(() => emitReferencePickMode(true));
  expect(out.dataset.mode).toBe("mode-reference-pick mode-alt-copy");

  act(() => emitReferencePickMode(false));
  expect(out.dataset.mode).toBe("mode-alt-copy");
});

// ── 光标规则落盘核对（§9 逐值；像素效果归 CEO 浏览器走查）──
test("globals.css carries the SVG cursor and mode descendant rules", () => {
  // vitest 以 web/ 为 cwd；import.meta.url 在 jsdom 环境不是 file: scheme。
  const css = readFileSync(resolve(process.cwd(), "app/globals.css"), "utf8");
  // SVG 光标：20×20 显示 / viewBox 24.2461×24.2729 / 热点 3 2 / fallback default
  expect(css).toContain("width='20' height='20'");
  expect(css).toContain("viewBox='0 0 24.2461 24.2729'");
  expect(css).toContain(") 3 2, default");
  // 三层构造：白描边 1.3125 + ink-dark 深填充（#17181a，非 LibTV #181818）+ feDropShadow
  expect(css).toContain("stroke-width='1.3125'");
  expect(css).toContain("%2317181a");
  expect(css).toContain("stdDeviation='0.875'");
  expect(css).toContain("dy='1.75'");
  expect(css).not.toContain("%23181818");
  // 表面分工：edge 命中区 pointer、Alt 拖拽 copy、拾取三态
  expect(css).toContain("[data-workflow-edge]");
  expect(css).toContain("mode-alt-copy");
  expect(css).toContain("cursor: copy");
  expect(css).toContain('mode-reference-pick [data-ref-pickable="0"]');
  expect(css).toContain('mode-reference-pick [data-ref-pickable="1"]');
  expect(css).toContain('mode-reference-pick [data-ref-pickable="connected"]');
});

// ── 节点卡：data-ref-pickable 仅拾取激活期挂载 ──
test("node card mounts data-ref-pickable only while pick mode supplies a state", () => {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "text", { x: 0, y: 0 }).workflow;
  const node = workflow.nodes.at(-1)!;
  const host = render(
    <WorkflowNodeCard
      node={node}
      selected={false}
      highlighted={false}
      refPickable="1"
      connectionDraft={null}
      inputConnectable
      outputConnectable
      canvasZoom={1}
      onSelect={() => {}}
      onFocusAgent={() => {}}
      onPortClick={() => {}}
      onPortPointerDown={() => {}}
      onDragStart={() => {}}
      onResizeStart={() => {}}
      onTryAction={() => {}}
      onTitleRename={() => {}}
    />,
  );
  const card = host.querySelector<HTMLElement>("[data-node-card]")!;
  expect(card.dataset.refPickable).toBe("1");

  act(() => root!.render(
    <WorkflowNodeCard
      node={node}
      selected={false}
      highlighted={false}
      connectionDraft={null}
      inputConnectable
      outputConnectable
      canvasZoom={1}
      onSelect={() => {}}
      onFocusAgent={() => {}}
      onPortClick={() => {}}
      onPortPointerDown={() => {}}
      onDragStart={() => {}}
      onResizeStart={() => {}}
      onTryAction={() => {}}
      onTitleRename={() => {}}
    />,
  ));
  expect(host.querySelector<HTMLElement>("[data-node-card]")!.hasAttribute("data-ref-pickable")).toBe(false);
});
