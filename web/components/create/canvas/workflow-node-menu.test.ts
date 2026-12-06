/** @vitest-environment jsdom */

/**
 * 创建菜单与「空白双击」判定的回归。
 *
 * 空白双击唤出创建菜单此前只有浏览器人工证据；这里把两件事锁进单测：
 *  1) 双击落在浮层上不算空白（判空豁免）；
 *  2) 菜单数据源 CANVAS_CREATABLE_NODE_KINDS 与实际模板一一对应——
 *     缺模板的 kind 会在菜单里被静默过滤掉（这正是「命中 12/13」那类问题的成因）。
 */

import assert from "node:assert/strict";
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { isRetiredNodeKind, workflowNodeTemplates, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { CANVAS_CREATABLE_NODE_KINDS } from "./canvas-types";
import { isCanvasFloatingOverlayTarget } from "../hooks/use-canvas-interactions";
import { NODE_RESHOOT_EVENT } from "../hooks/canvas-node-reshoot";
import { canRerenderNodeInMenu, NODE_MENU_GROUPS, WorkflowNodeMenu } from "./workflow-node-menu";

// Radix Popover / floating-ui 依赖 ResizeObserver，cmdk 依赖 scrollIntoView；jsdom 均未实现。
if (typeof globalThis.ResizeObserver !== "function") {
  Object.assign(globalThis, {
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
  });
}
if (typeof Element.prototype.scrollIntoView !== "function") {
  Object.assign(Element.prototype, { scrollIntoView: () => {} });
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

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

/** 本轮对齐新增、且应当出现在创建菜单里的 12 个 kind（skill 是 creatable:false，不该出现）。 */
const EXPECTED_MENU_KINDS: WorkflowNodeKind[] = [
  "drawing", "frame", "markdown", "svg", "html", "panorama",
  "compare", "chart", "colorgrade", "media-conversion", "batch-table", "config",
];

// ---------- 双击判空豁免 ----------

test("落在浮层内的双击不算空白画布", () => {
  for (const attr of ["data-quick-connect-panel", "data-pile-gallery", "data-reference-pick-banner"]) {
    const panel = document.createElement("div");
    panel.setAttribute(attr, "");
    const inner = document.createElement("span");
    panel.append(inner);
    document.body.append(panel);
    assert.equal(isCanvasFloatingOverlayTarget(inner), true, `${attr} 内应豁免`);
    panel.remove();
  }
});

test("普通画布元素与空目标是空白双击（不豁免）", () => {
  const viewport = document.createElement("div");
  viewport.setAttribute("data-canvas-viewport", "");
  document.body.append(viewport);
  assert.equal(isCanvasFloatingOverlayTarget(viewport), false);
  assert.equal(isCanvasFloatingOverlayTarget(null), false);
  assert.equal(isCanvasFloatingOverlayTarget(window), false, "非 Element 目标不豁免");
  viewport.remove();
});

// ---------- 创建菜单数据源 ----------

test("创建菜单含全部 12 个新 kind", () => {
  for (const kind of EXPECTED_MENU_KINDS) {
    assert.ok(CANVAS_CREATABLE_NODE_KINDS.includes(kind), `菜单缺 ${kind}`);
  }
});

test("技能节点不进创建菜单（creatable:false，现版本无创建入口）", () => {
  assert.equal(CANVAS_CREATABLE_NODE_KINDS.includes("skill"), false);
});

test("已退役 kind 不进创建菜单", () => {
  for (const kind of CANVAS_CREATABLE_NODE_KINDS) {
    assert.equal(isRetiredNodeKind(kind), false, `退役 kind ${kind} 不应可创建`);
  }
});

test("每个可创建 kind 都有模板：否则会在菜单里被静默过滤掉", () => {
  const missing = CANVAS_CREATABLE_NODE_KINDS.filter(
    (kind) => !workflowNodeTemplates.some((template) => template.kind === kind),
  );
  assert.deepEqual(missing, [], `以下 kind 可创建但无模板，菜单会静默丢项：${missing.join("、")}`);
});

test("菜单项文案可搜索：每个可创建 kind 都有非空 label 与 menuHint", () => {
  for (const kind of CANVAS_CREATABLE_NODE_KINDS) {
    const template = workflowNodeTemplates.find((item) => item.kind === kind)!;
    assert.ok(template.label.trim().length > 0, `${kind} 缺 label`);
    assert.ok((template.menuHint ?? "").trim().length > 0, `${kind} 缺 menuHint，搜索会失效`);
  }
});

test("家族分组完整：每个可建 kind 恰好在一组，分组外无散项", () => {
  const grouped = NODE_MENU_GROUPS.flatMap((group) => [...group.kinds]);
  assert.deepEqual([...grouped].sort(), [...CANVAS_CREATABLE_NODE_KINDS].sort(), "分组与可建集合必须一一对应");
  assert.equal(new Set(grouped).size, grouped.length, "分组内 kind 不得重复");
});

// ---------- 菜单组件本体 ----------

function mountMenu() {
  const spies = { onClose: vi.fn(), onPick: vi.fn(), onPickResource: vi.fn() };
  const host = render(createElement(WorkflowNodeMenu, {
    anchorLabel: null,
    position: { x: 120, y: 80 },
    ...spies,
  }));
  return { host, spies };
}

// Radix Popover 走 Portal 挂到 body，查询必须落到 document
const menuItems = () => [...document.querySelectorAll('[role="option"]')];
const itemByText = (text: string) => menuItems().find((item) => (item.textContent ?? "").includes(text));

test("菜单挂载后渲染标题、搜索框与关闭按钮", () => {
  mountMenu();
  assert.ok(document.querySelector("[data-menu]"), "应渲染菜单容器");
  assert.match(document.body.textContent ?? "", /添加节点/);
  assert.ok(document.querySelector('input[placeholder="搜索节点"]'), "应有搜索框");
  assert.ok(document.querySelector('[aria-label="关闭节点菜单"]'));
});

test("菜单渲染全部 12 个新 kind 条目", () => {
  mountMenu();
  for (const kind of EXPECTED_MENU_KINDS) {
    const label = workflowNodeTemplates.find((template) => template.kind === kind)!.label;
    assert.ok(itemByText(label), `菜单缺条目：${label}（${kind}）`);
  }
  assert.equal(itemByText("技能"), undefined, "技能节点不应出现在菜单");
});

test("点菜单项回调对应 kind", () => {
  const { spies } = mountMenu();
  const label = workflowNodeTemplates.find((template) => template.kind === "batch-table")!.label;
  const item = itemByText(label)!;
  act(() => { (item as HTMLElement).click(); });
  assert.equal(spies.onPick.mock.calls.length, 1);
  assert.equal(spies.onPick.mock.calls[0]![0], "batch-table");
});

test("组织分类含「文件夹」入口，选择时以 frame + folder 选项回调", () => {
  const { spies } = mountMenu();
  const folder = itemByText("文件夹");
  assert.ok(folder, "菜单应包含文件夹入口");
  act(() => { (folder as HTMLElement).click(); });
  assert.equal(spies.onPick.mock.calls.length, 1);
  assert.deepEqual(spies.onPick.mock.calls[0], ["frame", { folder: true }]);
});

test("搜索只过滤模板项；资源项（上传/历史）始终保留", () => {
  mountMenu();
  const input = document.querySelector('input[placeholder="搜索节点"]') as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  // 资源项不受搜索影响，是常驻动作，因此模板项与资源项要分开断言。
  const isResource = (item: Element) => /上传|从生成历史选择/.test(item.textContent ?? "");
  const templateItems = () => menuItems().filter((item) => !isResource(item));
  const resourceItems = () => menuItems().filter(isResource);

  act(() => {
    setter.call(input, "markdown");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const matched = templateItems();
  assert.equal(matched.length, 1, `模板项应只剩 1 个，实际 ${matched.map((item) => item.textContent).join("|")}`);
  assert.match(matched[0]!.textContent ?? "", /Markdown/);
  assert.equal(resourceItems().length, 2, "资源项应常驻");

  act(() => {
    setter.call(input, "绝无此节点zzz");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal(templateItems().length, 0);
  assert.equal(resourceItems().length, 2, "无匹配时资源项仍在");
});

test("菜单项选中态使用 bg-surface-hover 避免浅色主题下与弹层底同色不可见", () => {
  mountMenu();
  const options = menuItems();
  assert.ok(options.length > 0);
  for (const option of options) {
    assert.ok(option.classList.contains("data-selected:bg-surface-hover"), `菜单项缺少高亮底色：${option.textContent}`);
    assert.equal(option.classList.contains("data-selected:bg-surface-card"), false, `菜单项不应回退 bg-surface-card：${option.textContent}`);
  }
});

test("关闭按钮与资源项分别回调", () => {
  const { spies } = mountMenu();
  act(() => { (document.querySelector('[aria-label="关闭节点菜单"]') as HTMLElement).click(); });
  assert.equal(spies.onClose.mock.calls.length, 1);

  const upload = menuItems().find((item) => (item.textContent ?? "").includes("上传"));
  assert.ok(upload, "应有上传资源项");
  act(() => { (upload as HTMLElement).click(); });
  assert.equal(spies.onPickResource.mock.calls[0]![0], "upload");
});

test("P0-4 添加菜单徽标：script 核心 / 转换 本地 / 3D-BOX 3D，仅三处", () => {
  mountMenu();
  const badgeText = (kind: string) =>
    document.querySelector(`[data-menu-item="${kind}"] [data-menu-badge]`)?.textContent;
  assert.equal(badgeText("script"), "核心");
  assert.equal(badgeText("media-conversion"), "本地");
  assert.equal(badgeText("director"), "3D");
  assert.equal(document.querySelectorAll("[data-menu-badge]").length, 3);
});

test("无搜索时渲染 6 个家族分组标题，共 20 个菜单项（19 kind + 文件夹入口）", () => {
  mountMenu();
  const groups = [...document.querySelectorAll("[data-menu-group]")];
  assert.equal(groups.length, 6);
  assert.deepEqual(groups.map((el) => el.textContent), ["剧本与生成", "3D 与剪辑", "文档", "查看分析", "图像处理", "组织"]);
  assert.equal(document.querySelectorAll("[data-menu-item]").length, 20);
  // 剧本是核心，排在第一组第一位。
  assert.equal(document.querySelector("[data-menu-item]")?.getAttribute("data-menu-item"), "script");
});

test("有搜索时分组标题隐藏，结果打平", () => {
  mountMenu();
  const input = document.querySelector('input[placeholder="搜索节点"]') as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, "视频");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal(document.querySelectorAll("[data-menu-group]").length, 0);
  assert.ok(document.querySelectorAll("[data-menu-item]").length >= 1);
});

test("canRerenderNodeInMenu 仅对已完成且有结果的 image/video 节点返回 true", () => {
  assert.equal(canRerenderNodeInMenu({ kind: "image", status: "success", content: { kind: "image", url: "https://cdn.example/a.png" } }), true);
  assert.equal(canRerenderNodeInMenu({ kind: "video", status: "success", content: { kind: "video", videoUrl: "https://cdn.example/v.mp4" } }), true);
  assert.equal(canRerenderNodeInMenu({ kind: "video", status: "generating", content: { kind: "video", videoUrl: "https://cdn.example/v.mp4" } }), false);
  assert.equal(canRerenderNodeInMenu({ kind: "image", status: "default", content: { kind: "image" } }), false);
  assert.equal(canRerenderNodeInMenu({ kind: "text", status: "success", content: { kind: "text", body: "hello" } }), false);
});

test("已完成媒体节点打开菜单展示「新节点重拍（保留原稿与参考）」并触发回调或 reshoot 事件", () => {
  const onClose = vi.fn();
  const onRerenderAsNewNode = vi.fn();
  render(createElement(WorkflowNodeMenu, {
    anchorLabel: "镜头 01",
    anchorNode: { id: "node_v1", kind: "video", status: "success", content: { kind: "video", videoUrl: "https://cdn.example/v.mp4" } },
    position: { x: 120, y: 80 },
    onClose,
    onPick: vi.fn(),
    onPickResource: vi.fn(),
    onRerenderAsNewNode,
  }));

  const action = document.querySelector<HTMLElement>('[data-menu-action="rerender-new-node"]');
  assert.ok(action, "已完成视频节点应展示新节点重拍入口");
  assert.match(action.textContent ?? "", /新节点重拍/);
  assert.match(action.textContent ?? "", /保留原稿与参考/);

  act(() => { action.click(); });
  assert.equal(onRerenderAsNewNode.mock.calls.length, 1);
  assert.equal(onClose.mock.calls.length, 1);
});

test("未传 onRerenderAsNewNode 时对已完成媒体节点优雅回退派发 NODE_RESHOOT_EVENT", () => {
  const events: string[] = [];
  const listener = (event: Event) => {
    const id = (event as CustomEvent<{ nodeId?: string }>).detail?.nodeId;
    if (id) events.push(id);
  };
  window.addEventListener(NODE_RESHOOT_EVENT, listener);
  try {
    const onClose = vi.fn();
    render(createElement(WorkflowNodeMenu, {
      anchorLabel: "剧照 01",
      anchorNode: { id: "node_img1", kind: "image", status: "success", content: { kind: "image", url: "https://cdn.example/a.png" } },
      position: { x: 120, y: 80 },
      onClose,
      onPick: vi.fn(),
      onPickResource: vi.fn(),
    }));
    const action = document.querySelector<HTMLElement>('[data-menu-action="rerender-new-node"]');
    assert.ok(action);
    act(() => { action.click(); });
    assert.deepEqual(events, ["node_img1"]);
    assert.equal(onClose.mock.calls.length, 1);
  } finally {
    window.removeEventListener(NODE_RESHOOT_EVENT, listener);
  }
});
