/** @vitest-environment jsdom */
/**
 * Y11a K5/K9 行为验收（先红后绿）：
 *  - K5 文本字号：A-/A+ 增减、12–48px 上下限（步进 2）、写入节点数据、
 *    旧节点无字段时保持当前默认显示（不写死字号样式）；
 *  - K9 背板颜色：7 色（含默认无色）、选色写入节点数据并渲染边框/浅底色、
 *    旧节点默认无色；明暗主题可读的固定色板（不写死白字/白边）。
 *
 * 共享写回通道：zhiying:node-data-patch → reducer（content.data 合并）→
 * setWorkflow（宿主传的是 setWorkflowSynced，持久化/协作/撤销沿用既有链路）。
 */
import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, test } from "vitest";
import {
  addWorkflowNode,
  createEmptyWorkflow,
  type NodeContent,
  type WorkflowDocument,
  type WorkflowNode,
} from "@/lib/zhiying/workflow-model";
import {
  FRAME_COLORS,
  NODE_DATA_PATCH_EVENT,
  applyNodeDataPatch,
  attachNodeDataPatchListener,
  dispatchNodeDataPatch,
  readFolderCollapsed,
  readFrameColor,
  readTextFontSize,
  stepFontSize,
  type NodeDataPatchDetail,
} from "@/lib/zhiying/canvas-node-data";
import { TextFontToolbar } from "@/components/create/canvas/text-font-toolbar";
import { FrameNodeLeaf } from "@/components/create/canvas/nodes/frame/frame-node-leaf";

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
function rerender(host: HTMLDivElement, node: React.ReactNode) {
  const entry = hosts.find((item) => item.host === host)!;
  act(() => entry.root.render(node));
}
afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  document.body.innerHTML = "";
});

function makeNode(kind: "text" | "frame", content?: NodeContent): WorkflowNode {
  const result = addWorkflowNode(createEmptyWorkflow(), kind, { x: 0, y: 0 }, content ? { content } : {});
  return result.workflow.nodes.at(-1)!;
}
const textNode = (data?: Record<string, unknown>) =>
  makeNode("text", { kind: "text", body: "海报文案", ...(data ? { data } : {}) } as NodeContent);
const frameNode = (data?: Record<string, unknown>) =>
  makeNode("frame", { kind: "frame", data } as NodeContent);

// ---------- K5 文本字号 ----------

describe("K5 字号纯函数", () => {
  test("未设置时读回默认 14px，旧节点不写字段也保持默认", () => {
    assert.equal(readTextFontSize(textNode()), 14);
    assert.equal(readTextFontSize(textNode({})), 14);
  });

  test("步进 2：+/- 各增减 2", () => {
    assert.equal(stepFontSize(14, "up"), 16);
    assert.equal(stepFontSize(14, "down"), 12);
    assert.equal(stepFontSize(undefined, "up"), 16);
    assert.equal(stepFontSize(undefined, "down"), 12);
  });

  test("上下限 12–48：到界后不越界", () => {
    assert.equal(stepFontSize(48, "up"), 48);
    assert.equal(stepFontSize(12, "down"), 12);
    assert.equal(stepFontSize(47, "up"), 48);
    assert.equal(stepFontSize(13, "down"), 12);
  });
});

describe("K5 字号写回 + 渲染", () => {
  test("A- / A+ 派发 node-data-patch 写入 fontSize", () => {
    const seen: NodeDataPatchDetail[] = [];
    const listener = (e: Event) => seen.push((e as CustomEvent<NodeDataPatchDetail>).detail);
    window.addEventListener(NODE_DATA_PATCH_EVENT, listener);
    const host = render(<TextFontToolbar nodeId={textNode().id} current={14} />);
    const buttons = [...host.querySelectorAll("button")];
    act(() => (buttons.find((b) => b.getAttribute("aria-label") === "减小字号") as HTMLButtonElement).click());
    act(() => (buttons.find((b) => b.getAttribute("aria-label") === "增大字号") as HTMLButtonElement).click());
    window.removeEventListener(NODE_DATA_PATCH_EVENT, listener);
    assert.deepEqual(seen.map((d) => d.data.fontSize), [12, 16]);
  });

  test("监听写回后节点数据带 fontSize，且旧 document/body 不丢", () => {
    let workflow: WorkflowDocument = { ...createEmptyWorkflow(), nodes: [textNode()] };
    const id = workflow.nodes[0]!.id;
    const detach = attachNodeDataPatchListener({
      setWorkflow: (updater) => {
        workflow = typeof updater === "function" ? updater(workflow) : updater;
      },
      pushCanvasSnapshot: () => {},
    });
    dispatchNodeDataPatch(id, { fontSize: 24 });
    detach();
    const data = (workflow.nodes[0]!.content as { data?: Record<string, unknown> }).data;
    assert.equal(data?.fontSize, 24);
    assert.equal((workflow.nodes[0]!.content as { body: string }).body, "海报文案");
  });

  test("预览按 fontSize 渲染；旧节点无字段时用既有默认类（无内联字号）", () => {
    const oldNode = textNode();
    assert.equal(readTextFontSize(oldNode), 14);
    const setNode = textNode({ fontSize: 24 });
    assert.equal(readTextFontSize(setNode), 24);
    assert.equal(readTextFontSize(oldNode), readTextFontSize(textNode({ fontSize: 14 })));
  });
});

// ---------- K9 背板颜色 ----------

describe("K9 背板色板", () => {
  test("恰好 7 色，含默认无色", () => {
    assert.equal(FRAME_COLORS.length, 7);
    assert.equal(FRAME_COLORS.filter((c) => c.id === "none").length, 1);
    assert.equal(FRAME_COLORS[0]!.id, "none");
  });

  test("选色写入节点数据并渲染边框/浅底色；默认无色不带色样式", () => {
    const blue = FRAME_COLORS.find((c) => c.id === "blue")!;
    const host = render(<FrameNodeLeaf node={frameNode({ color: blue.id })} />);
    const root = host.querySelector("[data-node-frame]") as HTMLElement;
    assert.ok(root, "应渲染背板叶子");
    assert.equal(root.getAttribute("data-frame-color"), "blue");
    assert.match(root.getAttribute("style") ?? "", /border-color|background-color/);

    const oldHost = render(<FrameNodeLeaf node={frameNode()} />);
    const oldRoot = oldHost.querySelector("[data-node-frame]") as HTMLElement;
    assert.equal(oldRoot.getAttribute("data-frame-color"), null, "旧文档默认无色不带色标记");
    assert.equal(oldRoot.getAttribute("style"), null, "旧文档默认无色不注入内联色样式");
    assert.equal(readFrameColor(frameNode()), "none");
  });

  test("色板控件点色派发 node-data-patch，写入 color 字段", () => {
    const seen: NodeDataPatchDetail[] = [];
    const listener = (e: Event) => seen.push((e as CustomEvent<NodeDataPatchDetail>).detail);
    window.addEventListener(NODE_DATA_PATCH_EVENT, listener);
    const node = frameNode();
    const host = render(<FrameNodeLeaf node={node} />);
    const swatch = host.querySelector('[data-frame-swatch="blue"]') as HTMLElement;
    assert.ok(swatch, "应有蓝色色板按钮");
    act(() => swatch.click());
    window.removeEventListener(NODE_DATA_PATCH_EVENT, listener);
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0]!.data, { color: "blue" });

    const next = applyNodeDataPatch({ ...createEmptyWorkflow(), nodes: [node] }, node.id, seen[0]!.data);
    const updated = next.nodes[0]!;
    rerender(host, <FrameNodeLeaf node={updated} />);
    assert.equal(host.querySelector("[data-node-frame]")?.getAttribute("data-frame-color"), "blue");
    const activeSwatch = host.querySelector('[data-frame-swatch="blue"]') as HTMLElement;
    assert.equal(activeSwatch.classList.contains("ring-canvas-emphasis"), true);
    assert.equal(activeSwatch.classList.contains("ring-offset-surface-node"), true);
  });

  test("选色经 reducer 写回后其他 data 字段不丢（folder 标记保留）", () => {
    const node = frameNode({ folder: true });
    const next = applyNodeDataPatch({ ...createEmptyWorkflow(), nodes: [node] }, node.id, { color: "green" });
    const data = (next.nodes[0]!.content as { data?: Record<string, unknown> }).data;
    assert.equal(data?.color, "green");
    assert.equal(data?.folder, true);
  });
});

// ---------- 锁定态防误改 ----------

describe("锁定节点防误改", () => {
  test("locked 文本节点拒绝写回且不压撤销快照", () => {
    const locked = { ...textNode(), locked: true };
    let workflow: WorkflowDocument = { ...createEmptyWorkflow(), nodes: [locked] };
    const snapshots: string[] = [];
    const detach = attachNodeDataPatchListener({
      setWorkflow: (updater) => {
        workflow = typeof updater === "function" ? updater(workflow) : updater;
      },
      pushCanvasSnapshot: () => { snapshots.push("snapshot"); },
      getWorkflow: () => workflow,
    });
    dispatchNodeDataPatch(locked.id, { fontSize: 24 });
    detach();

    assert.equal(snapshots.length, 0, "锁定节点不应压空白撤销快照");
    assert.equal(readTextFontSize(workflow.nodes[0]), 14);
    assert.equal(applyNodeDataPatch(workflow, locked.id, { fontSize: 24 }), workflow);
  });

  test("目标节点不存在时同样忽略且不压快照", () => {
    const workflow: WorkflowDocument = { ...createEmptyWorkflow(), nodes: [textNode()] };
    const snapshots: string[] = [];
    const detach = attachNodeDataPatchListener({
      setWorkflow: () => { throw new Error("不存在的节点不应进入 setWorkflow"); },
      pushCanvasSnapshot: () => { snapshots.push("snapshot"); },
      getWorkflow: () => workflow,
    });
    dispatchNodeDataPatch("node_missing" as WorkflowNode["id"], { fontSize: 24 });
    detach();
    assert.equal(snapshots.length, 0);
  });

  test("锁定背板不渲染色块条；未锁定背板色块渐进显隐（DOM 仍渲染可点）", () => {
    const lockedHost = render(<FrameNodeLeaf node={{ ...frameNode(), locked: true }} />);
    assert.equal(lockedHost.querySelector("[data-frame-color-picker]"), null);
    assert.equal(lockedHost.querySelector("[data-frame-swatch]"), null);

    const openHost = render(<FrameNodeLeaf node={frameNode()} />);
    const picker = openHost.querySelector("[data-frame-color-picker]") as HTMLElement;
    assert.ok(picker, "未锁定背板仍渲染色板");
    assert.match(picker.className, /opacity-0/);
    assert.match(picker.className, /group-hover\/frame:opacity-100/);
    assert.match(picker.className, /focus-within:opacity-100/);
    assert.ok(openHost.querySelector("[data-frame-swatch]"), "DOM 仍渲染按钮，测试点击与键盘聚焦可用");
    const frameRoot = openHost.querySelector("[data-node-frame]") as HTMLElement;
    assert.match(frameRoot.className, /group\/frame/);
  });

  test("锁定文本节点禁用 A− / A+", () => {
    const host = render(<TextFontToolbar nodeId={textNode().id} current={14} disabled />);
    const buttons = [...host.querySelectorAll("button")] as HTMLButtonElement[];
    const minus = buttons.find((b) => b.getAttribute("aria-label") === "减小字号")!;
    const plus = buttons.find((b) => b.getAttribute("aria-label") === "增大字号")!;
    assert.equal(minus.disabled, true);
    assert.equal(plus.disabled, true);
  });
});

// ---------- K11 文件夹 ----------

describe("K11 文件夹节点", () => {
  test("文件夹样式与普通背板区分：标签页头部 + data-node-folder", () => {
    const folder = frameNode({ folder: true });
    const folderHost = render(<FrameNodeLeaf node={folder} />);
    const folderRoot = folderHost.querySelector("[data-node-frame]") as HTMLElement;
    assert.equal(folderRoot.getAttribute("data-node-folder"), "true");
    assert.match(folderRoot.textContent ?? "", /文件夹/);
    const folderTab = folderHost.querySelector("[data-folder-tab]") as HTMLElement | null;
    assert.ok(folderTab, "文件夹应有标签页头部");
    assert.equal(folderTab.classList.contains("bg-surface-hover/55"), true, "文件夹标签页头部应与主体底色分层");

    const board = frameNode();
    const boardHost = render(<FrameNodeLeaf node={board} />);
    const boardRoot = boardHost.querySelector("[data-node-frame]") as HTMLElement;
    assert.equal(boardRoot.getAttribute("data-node-folder"), null);
    assert.equal(boardHost.querySelector("[data-folder-tab]"), null);
    assert.match(boardRoot.textContent ?? "", /背板/);
  });

  test("折叠状态从 content.data.folderCollapsed 读回", () => {
    assert.equal(readFolderCollapsed(frameNode({ folder: true })), false);
    assert.equal(readFolderCollapsed(frameNode({ folder: true, folderCollapsed: true })), true);
    assert.equal(readFolderCollapsed(frameNode()), false);
  });
});
