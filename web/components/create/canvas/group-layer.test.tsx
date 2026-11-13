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

  it("分镜组显示分镜标识与镜头序号；旧组缺 kind 不显示新标识", () => {
    const group = {
      id: "grp_story",
      title: "分镜组 1",
      nodeIds: ["node_1", "node_2"] as const,
      collapsed: false,
      kind: "storyboard" as const,
      order: ["node_2", "node_1"] as const,
    } as unknown as NodeGroup;
    const byId = new Map([
      ["node_1", node("node_1", 0, 0)],
      ["node_2", node("node_2", 200, 0)],
    ]);

    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root!.render(<GroupLayer groups={[group]} nodesById={byId} />));
    const frame = container.querySelector<HTMLElement>('[data-node-group="grp_story"]')!;
    expect(frame.getAttribute("data-group-kind")).toBe("storyboard");
    expect(frame.textContent).toContain("分镜");
    expect(frame.textContent).toContain("镜 1");
    expect(frame.textContent).toContain("镜 2");

    const legacy = { id: "grp_old", title: "分组 1", nodeIds: ["node_1"], collapsed: false } as unknown as NodeGroup;
    act(() => root!.render(<GroupLayer groups={[legacy]} nodesById={byId} />));
    const oldFrame = container.querySelector<HTMLElement>('[data-node-group="grp_old"]')!;
    expect(oldFrame.getAttribute("data-group-kind")).toBe("normal");
    expect(oldFrame.textContent).not.toContain("分镜");
    expect(oldFrame.textContent).not.toContain("引用");
  });

  it("引用组显示引用标识；选中组外下游时提供整组连接动作", () => {
    const group = {
      id: "grp_ref",
      title: "引用组 1",
      nodeIds: ["node_1", "node_2"] as const,
      collapsed: false,
      kind: "reference" as const,
    } as unknown as NodeGroup;
    const byId = new Map([
      ["node_1", node("node_1", 0, 0)],
      ["node_2", node("node_2", 200, 0)],
      ["node_down", node("node_down", 500, 0)],
    ]);
    const onGroupAction = vi.fn();

    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root!.render(
      <GroupLayer groups={[group]} nodesById={byId} selectedNodeId={"node_down" as never} onGroupAction={onGroupAction} />,
    ));
    const frame = container.querySelector<HTMLElement>('[data-node-group="grp_ref"]')!;
    expect(frame.getAttribute("data-group-kind")).toBe("reference");
    expect(frame.textContent).toContain("引用");
    const connect = frame.querySelector<HTMLElement>("[data-group-connect]")!;
    expect(connect).not.toBeNull();
    act(() => connect.click());
    expect(onGroupAction).toHaveBeenCalledWith("grp_ref", "connect");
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
