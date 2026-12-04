/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type NodeGroup, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { SELECTION_ALIGN_EVENT, type SelectionAlignEventDetail } from "@/lib/zhiying/selection-align";
import { CONTAINER_OP_EVENT, type ContainerOpDetail } from "@/lib/zhiying/container-ops";
import { PILE_OPEN_EVENT, PILE_SELECTION_EVENT } from "../hooks/canvas-pile-actions";
import { clampBarShift, GroupLayer, MultiSelectLayer } from "./multi-select-layer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function makeNodes(): WorkflowNode[] {
  let workflow = createEmptyWorkflow();
  workflow = addWorkflowNode(workflow, "text", { x: 100, y: 100 }).workflow;
  workflow = addWorkflowNode(workflow, "video", { x: 400, y: 320 }).workflow;
  return workflow.nodes;
}

function render(node: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  hosts.push({ host, root });
  return host;
}

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

const CALLBACKS = {
  onArrange: vi.fn(),
  onDuplicate: vi.fn(),
  onGroup: vi.fn(),
  onGroupStoryboard: vi.fn(),
  onGroupReference: vi.fn(),
  onBatchConnect: vi.fn(),
  onAddToChat: vi.fn(),
};

test("multi-select layer renders dashed rect and toolbar for 2+ nodes", () => {
  const host = render(<MultiSelectLayer nodes={makeNodes()} {...CALLBACKS} />);
  expect(host.querySelector("[data-multi-select-rect]")).not.toBeNull();
  const toolbar = host.querySelector("[data-multi-select-toolbar]");
  expect(toolbar).not.toBeNull();
  expect(toolbar?.textContent).toContain("创建副本");
  expect(toolbar?.textContent).toContain("添加到Chat");
});

test("multi-select layer hides for fewer than 2 nodes", () => {
  const [solo] = makeNodes();
  const host = render(<MultiSelectLayer nodes={[solo]} {...CALLBACKS} />);
  expect(host.querySelector("[data-multi-select-rect]")).toBeNull();
  expect(host.querySelector("[data-multi-select-toolbar]")).toBeNull();
});

test("toolbar buttons dispatch arrange/duplicate/add-to-chat; 打组 menu item dispatches group", async () => {
  render(<MultiSelectLayer nodes={makeNodes()} {...CALLBACKS} />);
  const byLabel = (label: string) => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent.includes(label) || item.getAttribute("aria-label")?.includes(label));
    assert(button, `button ${label} missing`);
    return button;
  };
  act(() => byLabel("排列选中节点").click());
  expect(CALLBACKS.onArrange).toHaveBeenCalledTimes(1);
  act(() => byLabel("创建副本").click());
  expect(CALLBACKS.onDuplicate).toHaveBeenCalledTimes(1);
  act(() => byLabel("添加到Chat").click());
  expect(CALLBACKS.onAddToChat).toHaveBeenCalledTimes(1);
  act(() => byLabel("打组").click());
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const menuItem = [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === "打组");
  assert(menuItem, "打组 menu item missing");
  act(() => (menuItem as HTMLElement).click());
  expect(CALLBACKS.onGroup).toHaveBeenCalledTimes(1);
});

test("多选栏批量连接按钮与分镜/引用组菜单项回调", async () => {
  const nodes = makeNodes();
  render(<MultiSelectLayer nodes={nodes} {...CALLBACKS} />);
  const batch = [...document.querySelectorAll("button")].find((item) => item.textContent.includes("批量连接"));
  assert(batch, "批量连接 button missing");
  act(() => batch.click());
  expect(CALLBACKS.onBatchConnect).toHaveBeenCalledTimes(1);

  const trigger = [...document.querySelectorAll("button")].find((item) => item.textContent.includes("打组"));
  act(() => trigger!.click());
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const storyboard = [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent === "创建分镜组");
  const reference = [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent === "创建引用组");
  assert(storyboard, "创建分镜组 menu item missing");
  assert(reference, "创建引用组 menu item missing");
  act(() => (storyboard as HTMLElement).click());
  expect(CALLBACKS.onGroupStoryboard).toHaveBeenCalledTimes(1);
  act(() => (reference as HTMLElement).click());
  expect(CALLBACKS.onGroupReference).toHaveBeenCalledTimes(1);
});

test("group layer renders one backdrop per group around member bounds", () => {
  const nodes = makeNodes();
  const groups: NodeGroup[] = [{ id: "grp_1", title: "分组 1", nodeIds: nodes.map((node) => node.id), collapsed: false }];
  const host = render(<GroupLayer groups={groups} nodesById={new Map(nodes.map((node) => [node.id, node]))} />);
  const backdrop = host.querySelector("[data-node-group=grp_1]");
  expect(backdrop).not.toBeNull();
  expect(backdrop?.textContent).toContain("分组 1");
});

// G2 ③ 堆叠：多选栏「堆叠」发 pile-selection；kind:"pile" 折叠组渲成堆叠卡，点卡发 pile-open。
test("打组菜单「堆叠」项发 PILE_SELECTION_EVENT（全量选中 id）", async () => {
  const nodes = makeNodes();
  const received: CustomEvent[] = [];
  const listener = (event: Event) => received.push(event as CustomEvent);
  window.addEventListener(PILE_SELECTION_EVENT, listener);
  render(<MultiSelectLayer nodes={nodes} {...CALLBACKS} />);
  const trigger = [...document.querySelectorAll("button")].find((item) => item.textContent.includes("打组"));
  act(() => trigger!.click());
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const item = [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent === "堆叠");
  assert(item, "堆叠 menu item missing");
  act(() => (item as HTMLElement).click());
  window.removeEventListener(PILE_SELECTION_EVENT, listener);
  assert.equal(received.length, 1);
  assert.deepEqual(received[0]!.detail, { nodeIds: nodes.map((node) => node.id) });
});

test("pile 折叠组渲成堆叠卡（data-pile-stack），点击发 PILE_OPEN_EVENT", () => {
  const nodes = makeNodes();
  const groups: NodeGroup[] = [{ id: "pile_1", title: "堆叠 1", nodeIds: nodes.map((node) => node.id), collapsed: true, kind: "pile" }];
  const received: CustomEvent[] = [];
  const listener = (event: Event) => received.push(event as CustomEvent);
  window.addEventListener(PILE_OPEN_EVENT, listener);
  const host = render(<GroupLayer groups={groups} nodesById={new Map(nodes.map((node) => [node.id, node]))} />);
  const card = host.querySelector<HTMLElement>("[data-pile-stack=pile_1]");
  expect(card).not.toBeNull();
  expect(card?.textContent).toContain("堆叠 1");
  expect(card?.textContent).toContain("2 项");
  act(() => card!.click());
  window.removeEventListener(PILE_OPEN_EVENT, listener);
  assert.equal(received.length, 1);
  assert.deepEqual(received[0]!.detail, { groupId: "pile_1" });
});

test("非 pile 折叠组仍渲普通折叠卡（不出现堆叠卡）", () => {
  const nodes = makeNodes();
  const groups: NodeGroup[] = [{ id: "grp_2", title: "分组 2", nodeIds: nodes.map((node) => node.id), collapsed: true }];
  const host = render(<GroupLayer groups={groups} nodesById={new Map(nodes.map((node) => [node.id, node]))} />);
  expect(host.querySelector("[data-pile-stack]")).toBeNull();
  expect(host.querySelector("[data-node-group=grp_2]")).not.toBeNull();
});

// ── 多选对齐条：已选 pill + 8 对齐图标直达 + 排布下拉。 ──
test("多选栏渲已选数 pill 与 8 个对齐图标；等距在 2 节点时禁用", () => {
  const nodes = makeNodes();
  const host = render(<MultiSelectLayer nodes={nodes} {...CALLBACKS} />);
  const toolbar = host.querySelector("[data-multi-select-toolbar]")!;
  expect(toolbar.querySelector("[data-multi-select-count]")?.textContent).toBe("已选 2");
  const icons = toolbar.querySelectorAll("[data-align-mode]");
  expect(icons.length).toBe(8);
  for (const mode of ["left", "centerX", "right", "top", "centerY", "bottom", "distributeX", "distributeY"]) {
    assert(toolbar.querySelector(`[data-align-mode="${mode}"]`), `${mode} icon missing`);
  }
  const dx = toolbar.querySelector("[data-align-mode=distributeX]") as HTMLButtonElement;
  const dy = toolbar.querySelector("[data-align-mode=distributeY]") as HTMLButtonElement;
  expect(dx.disabled).toBe(true);
  expect(dy.disabled).toBe(true);
  expect((toolbar.querySelector("[data-align-mode=left]") as HTMLButtonElement).disabled).toBe(false);
});

test("对齐图标点击发 SELECTION_ALIGN_EVENT（选中 id + mode）", () => {
  const nodes = makeNodes();
  const received: SelectionAlignEventDetail[] = [];
  const listener = (event: Event) => received.push((event as CustomEvent<SelectionAlignEventDetail>).detail);
  window.addEventListener(SELECTION_ALIGN_EVENT, listener);
  const host = render(<MultiSelectLayer nodes={nodes} {...CALLBACKS} />);
  const left = host.querySelector("[data-align-mode=left]") as HTMLElement;
  act(() => left.click());
  window.removeEventListener(SELECTION_ALIGN_EVENT, listener);
  assert.equal(received.length, 1);
  assert.deepEqual(received[0], { nodeIds: nodes.map((node) => node.id), mode: "left" });
});

test("排布下拉含行/列/网格三项，点击发对应 mode", async () => {
  const nodes = makeNodes();
  const received: SelectionAlignEventDetail[] = [];
  const listener = (event: Event) => received.push((event as CustomEvent<SelectionAlignEventDetail>).detail);
  window.addEventListener(SELECTION_ALIGN_EVENT, listener);
  render(<MultiSelectLayer nodes={nodes} {...CALLBACKS} />);
  const trigger = [...document.querySelectorAll("button")].find((item) => item.textContent.includes("排布"));
  assert(trigger, "排布 trigger missing");
  act(() => trigger.click());
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  for (const label of ["排成一行", "排成一列", "网格排列"]) {
    assert([...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent === label), `${label} missing`);
  }
  const row = [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent === "排成一行") as HTMLElement;
  act(() => row.click());
  window.removeEventListener(SELECTION_ALIGN_EVENT, listener);
  assert.equal(received.length, 1);
  assert.deepEqual(received[0], { nodeIds: nodes.map((node) => node.id), mode: "row" });
});

test("clampBarShift：左右溢出回拉 8px 安全区；放得下返回 0", () => {
  assert.equal(clampBarShift(100, 900, 1600, 1), 0);
  assert.equal(clampBarShift(-50, 900, 1600, 1), 58);
  assert.equal(clampBarShift(800, 900, 1600, 1), -108);
  assert.equal(clampBarShift(-50, 900, 1600, 2), 29);
  assert.equal(clampBarShift(0, 100, 1600, 0), 8);
  assert.equal(clampBarShift(0, 1200, 1000, 1), -100);
});

test("带 zoom/pan 挂载多选栏不崩（clamp 实测走 effect，jsdom 只验渲染）", () => {
  const host = render(<MultiSelectLayer nodes={makeNodes()} zoom={1} pan={{ x: 0, y: 0 }} {...CALLBACKS} />);
  expect(host.querySelector("[data-multi-select-toolbar]")).not.toBeNull();
  expect(host.querySelector("[data-multi-select-count]")?.textContent).toBe("已选 2");
});

test("选区含容器：创建副本发 CONTAINER_OP_EVENT，不走普通 onDuplicate", () => {
  CALLBACKS.onDuplicate.mockClear();
  const frame = { ...makeNodes()[0], id: "node_frame" as WorkflowNodeId, kind: "frame" as const };
  const nodes = [frame, ...makeNodes()];
  const received: ContainerOpDetail[] = [];
  const listener = (event: Event) => received.push((event as CustomEvent<ContainerOpDetail>).detail);
  window.addEventListener(CONTAINER_OP_EVENT, listener);
  render(<MultiSelectLayer nodes={nodes} {...CALLBACKS} />);
  const button = [...document.querySelectorAll("button")].find((item) => item.textContent.includes("创建副本"));
  act(() => button!.click());
  window.removeEventListener(CONTAINER_OP_EVENT, listener);
  assert.equal(received.length, 1);
  assert.deepEqual(received[0], { action: "duplicate", nodeIds: nodes.map((node) => node.id) });
  expect(CALLBACKS.onDuplicate).not.toHaveBeenCalled();
});

// ── 容器铬件（本轮新增）：GroupLayer 顺带渲容器折叠卡/把手，走 container-op 事件桥。 ──
test("折叠容器渲整卡覆盖（data-container-collapsed + N 项），展开钮发 expand op", () => {
  const frame = { ...makeNodes()[0], id: "node_frame" as WorkflowNodeId, kind: "frame" as const, config: { collapsed: true } };
  const child = { ...makeNodes()[1], config: { containerId: "node_frame" } };
  const received: ContainerOpDetail[] = [];
  const listener = (event: Event) => received.push((event as CustomEvent<ContainerOpDetail>).detail);
  window.addEventListener(CONTAINER_OP_EVENT, listener);
  const host = render(<GroupLayer groups={[]} nodesById={new Map([frame, child].map((node) => [node.id, node]))} />);
  const card = host.querySelector<HTMLElement>("[data-container-collapsed=node_frame]");
  expect(card).not.toBeNull();
  expect(card!.textContent).toContain("1 项");
  const expand = [...card!.querySelectorAll("button")].find((item) => item.textContent.includes("展开"));
  assert(expand, "展开 button missing");
  act(() => expand.click());
  window.removeEventListener(CONTAINER_OP_EVENT, listener);
  assert.equal(received.length, 1);
  assert.deepEqual(received[0], { action: "expand", nodeIds: ["node_frame"] });
});

test("展开容器渲顶角铬件：折叠钮发 collapse op，把手 pointerdown 带容器+后代整组拖", () => {
  const frame = { ...makeNodes()[0], id: "node_frame" as WorkflowNodeId, kind: "frame" as const };
  const child = { ...makeNodes()[1], config: { containerId: "node_frame" } };
  const drags: string[][] = [];
  const received: ContainerOpDetail[] = [];
  const listener = (event: Event) => received.push((event as CustomEvent<ContainerOpDetail>).detail);
  window.addEventListener(CONTAINER_OP_EVENT, listener);
  const host = render(<GroupLayer groups={[]} nodesById={new Map([frame, child].map((node) => [node.id, node]))} onGroupFrameDragStart={(ids) => drags.push(ids)} />);
  const chip = host.querySelector<HTMLElement>("[data-container-chrome=node_frame]");
  expect(chip).not.toBeNull();
  expect(chip!.textContent).toContain("1 项");
  const collapse = chip!.querySelector<HTMLElement>('[aria-label*="折叠容器"]');
  assert(collapse, "折叠容器 button missing");
  act(() => collapse.click());
  const handle = chip!.querySelector<HTMLElement>('[aria-label*="拖动容器"]');
  assert(handle, "拖动容器 handle missing");
  act(() => handle.dispatchEvent(new window.Event("pointerdown", { bubbles: true })));
  window.removeEventListener(CONTAINER_OP_EVENT, listener);
  assert.equal(received.length, 1);
  assert.deepEqual(received[0], { action: "collapse", nodeIds: ["node_frame"] });
  assert.deepEqual(drags, [[frame.id, child.id]]);
});

test("多选含已完成草稿视频时展示「升正片 N」并触发 onPromoteDrafts", () => {
  const onPromoteDrafts = vi.fn();
  const host = render(<MultiSelectLayer nodes={makeNodes()} onPromoteDrafts={onPromoteDrafts} promotableDraftCount={2} {...CALLBACKS} />);
  const promoteBtn = host.querySelector<HTMLButtonElement>("[data-batch-promote-drafts]");
  expect(promoteBtn).not.toBeNull();
  expect(promoteBtn?.textContent).toContain("升正片 2");
  act(() => promoteBtn!.click());
  expect(onPromoteDrafts).toHaveBeenCalledTimes(1);
});
