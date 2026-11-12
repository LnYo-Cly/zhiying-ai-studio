/** @vitest-environment jsdom */

/**
 * 图片工具条菜单回归（处理菜单 / 模型编辑菜单）。
 *
 * 两个组件此前函数覆盖 0%。重点锁两件事：
 *  1) 动作串协议（transform|… / view-create|… / edit-prompt|…）不被改坏；
 *  2) 缺服务的能力项（去背景、AI 图层拆分）必须显式禁用并给出原因，不得假装可用。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { ImageGridMenu, ImageModelEditMenu, ImageProcessMenu } from "./image-toolbar-menus";
import { IMAGE_MODEL_EDIT_PRESETS } from "./image-edit-presets";

// Radix Popover 依赖 ResizeObserver；jsdom 未实现。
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

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  document.body.innerHTML = "";
});

const IMG = "data:image/svg+xml;base64,PHN2Zy8+";

/** 菜单走 Portal 挂到 body，统一在 document 上查。 */
const trigger = (label: string) => document.querySelector(`[aria-label="${label}"]`) as HTMLElement;
const textOf = (el: Element | null | undefined) => (el?.textContent ?? "").trim();

function menuButton(text: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll("button")].find((button) => textOf(button).includes(text)) as HTMLButtonElement | undefined;
}

async function openMenu(label: string) {
  await act(async () => { trigger(label).click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

// ---------- ImageProcessMenu ----------

test("处理菜单渲染触发钮，展开后出现本地处理与查看节点分组", async () => {
  render(<ImageProcessMenu onAction={vi.fn()} resolveImageSrc={() => IMG} />);
  assert.ok(trigger("处理"), "应有处理触发钮");
  await openMenu("处理");
  assert.ok(menuButton("裁剪"), "缺裁剪项");
  assert.ok(menuButton("标注"), "缺标注项");
  assert.ok(menuButton("调色节点"), "缺调色节点项");
  assert.ok(menuButton("对比节点"), "缺对比节点项");
});

test("缺服务的能力项显式禁用并给出原因，点击不回调", async () => {
  const onAction = vi.fn();
  render(<ImageProcessMenu onAction={onAction} resolveImageSrc={() => IMG} />);
  await openMenu("处理");
  // 缺能力项是 aria-disabled 的 span（不是 button），仍必须列出而非静默消失。
  const disabled = [...document.querySelectorAll('[aria-disabled="true"]')];
  const bg = disabled.find((el) => textOf(el).includes("去背景"));
  const layers = disabled.find((el) => textOf(el).includes("AI 图层拆分"));
  assert.ok(bg, "去背景应列出并标记禁用");
  assert.ok(layers, "AI 图层拆分应列出并标记禁用");
  assert.match(textOf(bg), /缺专用去背/, "去背景应写明缺服务原因");
  assert.match(textOf(layers), /缺图层拆分/, "图层拆分应写明缺服务原因");
  act(() => { (bg as HTMLElement).click(); });
  act(() => { (layers as HTMLElement).click(); });
  assert.equal(onAction.mock.calls.length, 0, "缺能力项不得派发动作");
});

test("尺寸项派发 transform|resize 动作串", async () => {
  const onAction = vi.fn();
  render(<ImageProcessMenu onAction={onAction} resolveImageSrc={() => IMG} />);
  await openMenu("处理");
  act(() => { menuButton("尺寸 50%")!.click(); });
  assert.equal(onAction.mock.calls[0]![0], 'transform|resize|{"scale":0.5}');
});

test("Y11a K1/K2 处理菜单含向左/右转 90° 与创建编辑副本，派发对应动作串", async () => {
  const onAction = vi.fn();
  render(<ImageProcessMenu onAction={onAction} resolveImageSrc={() => IMG} />);
  await openMenu("处理");
  assert.ok(menuButton("向左转 90°"), "缺向左转 90°");
  assert.ok(menuButton("向右转 90°"), "缺向右转 90°");
  assert.ok(menuButton("创建编辑副本"), "缺创建编辑副本");
  act(() => { menuButton("向左转 90°")!.click(); });
  assert.equal(onAction.mock.calls[0]![0], 'transform|rotate|{"direction":"left"}');

  await openMenu("处理");
  act(() => { menuButton("向右转 90°")!.click(); });
  assert.equal(onAction.mock.calls[1]![0], 'transform|rotate|{"direction":"right"}');

  await openMenu("处理");
  act(() => { menuButton("创建编辑副本")!.click(); });
  assert.equal(onAction.mock.calls[2]![0], "edit-copy");
});

test("宫格切分与查看节点派发对应动作串", async () => {
  const onAction = vi.fn();
  render(<ImageProcessMenu onAction={onAction} resolveImageSrc={() => IMG} />);
  await openMenu("处理");
  act(() => { menuButton("宫格切分 2×2")!.click(); });
  assert.equal(onAction.mock.calls[0]![0], 'transform|slice|{"cols":2,"rows":2}');

  await openMenu("处理");
  act(() => { menuButton("全景图 · 柱面")!.click(); });
  assert.equal(onAction.mock.calls[1]![0], "view-create|panorama|cylindrical");

  await openMenu("处理");
  act(() => { menuButton("调色节点")!.click(); });
  assert.equal(onAction.mock.calls[2]![0], "view-create|colorgrade");
});

test("无图时点裁剪不打开编辑器（缺图不该进编辑态）", async () => {
  render(<ImageProcessMenu onAction={vi.fn()} resolveImageSrc={() => null} />);
  await openMenu("处理");
  act(() => { menuButton("裁剪")!.click(); });
  assert.equal(document.querySelector("[data-crop-editor]"), null);
});

test("有图时点裁剪打开裁剪编辑器", async () => {
  render(<ImageProcessMenu onAction={vi.fn()} resolveImageSrc={() => IMG} />);
  await openMenu("处理");
  act(() => { menuButton("裁剪")!.click(); });
  assert.ok(document.querySelector("[data-crop-editor]"), "应进入裁剪编辑器");
});

test("有图时点标注打开标注编辑器", async () => {
  render(<ImageProcessMenu onAction={vi.fn()} resolveImageSrc={() => IMG} />);
  await openMenu("处理");
  act(() => { menuButton("标注")!.click(); });
  assert.ok(document.querySelector("[data-annotate-editor]"), "应进入标注编辑器");
});

// ---------- ImageModelEditMenu ----------

test("模型编辑菜单项派发 edit-prompt 动作串", async () => {
  const onAction = vi.fn();
  render(<ImageModelEditMenu onAction={onAction} />);
  assert.ok(trigger("模型编辑"));
  await openMenu("模型编辑");
  const first = [...document.querySelectorAll("button")].find((button) => textOf(button).includes("AI 生成全景图"));
  assert.ok(first, "缺 AI 生成全景图项");
  act(() => { first!.click(); });
  assert.equal(onAction.mock.calls[0]![0], "edit-prompt|ai-panorama");
});

// ---------- ImageGridMenu（P1：影策 nine_grid 对照） ----------

const GRID_LABELS: Array<[string, string]> = [
  ["多机位九宫格", "nine-grid"],
  ["剧情推演四宫格", "four-grid"],
  ["角色脸部三视图", "face-three-view"],
  ["产品三视图", "product-three-view"],
  ["25宫格连贯分镜", "grid-25"],
  ["角色三视图", "character-three-view"],
  ["电影级光影校正", "light-correction"],
  ["画面推演·3秒后", "projection-after"],
  ["画面推演·5秒前", "projection-before"],
];

test("宫格菜单渲染三组九项", async () => {
  render(<ImageGridMenu onAction={vi.fn()} />);
  assert.ok(trigger("宫格生成"));
  await openMenu("宫格生成");
  for (const [title] of [["宫格生成"], ["设定图"], ["光影推演"]]) {
    assert.ok([...document.querySelectorAll("div")].some((el) => textOf(el) === title), `缺分组 ${title}`);
  }
  for (const [label] of GRID_LABELS) {
    assert.ok(menuButton(label), `缺宫格项 ${label}`);
  }
});

test("宫格菜单项派发 edit-prompt 动作串且预设非空", async () => {
  const onAction = vi.fn();
  render(<ImageGridMenu onAction={onAction} />);
  await openMenu("宫格生成");
  act(() => { menuButton("多机位九宫格")!.click(); });
  assert.equal(onAction.mock.calls[0]![0], "edit-prompt|nine-grid");
  await openMenu("宫格生成");
  act(() => { menuButton("角色三视图")!.click(); });
  assert.equal(onAction.mock.calls[1]![0], "edit-prompt|character-three-view");
  for (const [, key] of GRID_LABELS) {
    const preset = IMAGE_MODEL_EDIT_PRESETS[key as keyof typeof IMAGE_MODEL_EDIT_PRESETS];
    assert.ok(preset && preset.length > 20, `预设 ${key} 为空或过短`);
  }
});
