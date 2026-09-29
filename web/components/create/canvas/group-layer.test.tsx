// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GroupLayer } from "./multi-select-layer";
import { setGroupDropTargetId } from "./group-drop-target";
import type { NodeGroup, WorkflowNode } from "@/lib/zhiying/workflow-model";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null; root = null;
  setGroupDropTargetId(null);
});

const node = (id: `node_${string}`, x: number, y: number) => ({
  id, box: { x, y, width: 100, height: 80 },
} as unknown as WorkflowNode);

describe("GroupLayer 组框交互", () => {
  it("pointerdown 在组框上以成员集合发起整组拖拽并命中（不再是 pointer-events-none）", () => {
    const onGroupFrameDragStart = vi.fn();
    const group = { id: "grp_1", title: "组 1", nodeIds: ["node_1" as const, "node_2" as const], collapsed: false } as unknown as NodeGroup;
    const byId = new Map([
      ["node_1", node("node_1", 0, 0)],
      ["node_2", node("node_2", 200, 120)],
    ]);

    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root!.render(
      <GroupLayer groups={[group]} nodesById={byId} onGroupFrameDragStart={onGroupFrameDragStart} />,
    ));

    const frame = container.querySelector<HTMLElement>('[data-node-group="grp_1"]');
    expect(frame).not.toBeNull();
    // 可命中性：不再是 pointer-events-none
    expect(getComputedStyle(frame!).pointerEvents).not.toBe("none");

    act(() => {
      frame!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(onGroupFrameDragStart).toHaveBeenCalledTimes(1);
    expect(onGroupFrameDragStart.mock.calls[0][0]).toEqual(["node_1", "node_2"]);
  });

  it("drop-target 命中时边线提亮 line-strong + canvas-emphasis 内衬；组框永远 solid 不虚线", () => {
    const group = { id: "grp_1", title: "组 1", nodeIds: ["node_1" as const], collapsed: false } as unknown as NodeGroup;
    const other = { id: "grp_2", title: "组 2", nodeIds: ["node_2" as const], collapsed: false } as unknown as NodeGroup;
    const byId = new Map([
      ["node_1", node("node_1", 0, 0)],
      ["node_2", node("node_2", 400, 400)],
    ]);

    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root!.render(<GroupLayer groups={[group, other]} nodesById={byId} />));

    const frame = container.querySelector<HTMLElement>('[data-node-group="grp_1"]')!;
    const otherFrame = container.querySelector<HTMLElement>('[data-node-group="grp_2"]')!;
    // 未命中：常规 solid line-soft 边，无高亮内衬，无 drop-target 标记。
    expect(frame.className).toContain("border-line-soft");
    expect(frame.className).not.toContain("border-dashed");
    expect(otherFrame.className).not.toContain("border-dashed");
    expect(frame.hasAttribute("data-group-drop-target")).toBe(false);

    act(() => setGroupDropTargetId("grp_1"));
    expect(frame.className).toContain("border-line-strong");
    expect(frame.className).not.toContain("border-dashed");
    expect(frame.hasAttribute("data-group-drop-target")).toBe(true);
    expect(frame.querySelector("span[aria-hidden]")?.className).toContain("bg-canvas-emphasis/");
    // 未命中的组保持原样。
    expect(otherFrame.className).toContain("border-line-soft");
    expect(otherFrame.hasAttribute("data-group-drop-target")).toBe(false);

    act(() => setGroupDropTargetId(null));
    expect(frame.className).toContain("border-line-soft");
  });
});
