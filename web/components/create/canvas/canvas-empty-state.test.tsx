/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { CanvasEmptyState } from "./canvas-empty-state";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  vi.restoreAllMocks();
});

function render(props: {
  canCreateNodes: boolean;
  onOpenMenu?: () => void;
  onEmptyTemplate?: (flow: string) => void;
}) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <CanvasEmptyState
        canCreateNodes={props.canCreateNodes}
        onOpenMenu={props.onOpenMenu ?? vi.fn()}
        onEmptyTemplate={props.onEmptyTemplate}
      />,
    );
  });
  return container;
}

function findButton(host: HTMLElement, text: string) {
  return Array.from(host.querySelectorAll("button")).find((button) => button.textContent?.includes(text));
}

test("只读模式下保留 data-canvas-empty-guide 且不展示创建入口与模板", () => {
  const host = render({ canCreateNodes: false, onEmptyTemplate: vi.fn() });

  expect(host.querySelector("[data-canvas-empty-guide]")).not.toBeNull();
  expect(host.textContent).toContain("当前工作区为空");
  expect(host.textContent).toContain("只读模式下无法添加节点");
  expect(host.querySelector("[data-canvas-empty-templates]")).toBeNull();
  expect(host.querySelectorAll("button")).toHaveLength(0);
});

test("可编辑空画布展示 3 步起手引导、4 套模板卡、主 CTA 与 BYOK 配置链接", () => {
  const onOpenMenu = vi.fn();
  const onEmptyTemplate = vi.fn();
  const host = render({ canCreateNodes: true, onOpenMenu, onEmptyTemplate });

  expect(host.querySelector("[data-canvas-empty-guide]")).not.toBeNull();
  expect(host.textContent).toContain("3 分钟快速出片");
  expect(host.textContent).toContain("从一个节点开始");
  expect(host.textContent).toContain("选模板或建节点");
  expect(host.textContent).toContain("配 BYOK / 模型");
  expect(host.textContent).toContain("草稿试拍转正片");

  const templateGrid = host.querySelector<HTMLElement>("[data-canvas-empty-templates]");
  expect(templateGrid).not.toBeNull();
  const templateButtons = Array.from(templateGrid!.querySelectorAll("button"));
  expect(templateButtons).toHaveLength(4);

  const expectedClicks: [string, string][] = [
    ["剧本 → 分镜 → 视频", "opening"],
    ["角色三视图定妆", "image-assets:character-portrait"],
    ["图生视频试拍", "opening"],
    ["智能剪辑成片", "clip"],
  ];

  for (const [label, expectedFlow] of expectedClicks) {
    onEmptyTemplate.mockClear();
    const button = templateButtons.find((item) => item.textContent?.includes(label));
    expect(button, `missing template card ${label}`).toBeTruthy();
    act(() => button!.click());
    expect(onEmptyTemplate).toHaveBeenCalledWith(expectedFlow);
  }

  act(() => findButton(host, "添加空白节点")?.click());
  expect(onOpenMenu).toHaveBeenCalledTimes(1);

  const byokLink = host.querySelector<HTMLAnchorElement>('a[href="/settings"]');
  expect(byokLink).not.toBeNull();
  expect(byokLink?.textContent).toContain("配置 BYOK 密钥");
});

test("支持收起与展开紧凑模式，收起后仍保留创建空白节点入口", () => {
  const onOpenMenu = vi.fn();
  const host = render({ canCreateNodes: true, onOpenMenu, onEmptyTemplate: vi.fn() });

  const collapse = findButton(host, "收起引导");
  expect(collapse).toBeTruthy();
  act(() => collapse!.click());

  expect(host.querySelector("[data-canvas-quickstart-compact]")).not.toBeNull();
  expect(host.querySelector("[data-canvas-empty-templates]")).toBeNull();
  expect(host.textContent).toContain("从一个节点开始");

  act(() => findButton(host, "添加空白节点")?.click());
  expect(onOpenMenu).toHaveBeenCalledTimes(1);

  const expand = findButton(host, "展开引导");
  expect(expand).toBeTruthy();
  act(() => expand!.click());

  expect(host.querySelector("[data-canvas-quickstart-guide]")).not.toBeNull();
  expect(host.querySelector("[data-canvas-empty-templates]")).not.toBeNull();
});

test("未传入 onEmptyTemplate 时隐藏模板网格并保留空白节点与 BYOK 入口", () => {
  const host = render({ canCreateNodes: true });

  expect(host.querySelector("[data-canvas-empty-guide]")).not.toBeNull();
  expect(host.querySelector("[data-canvas-empty-templates]")).toBeNull();
  expect(findButton(host, "添加空白节点")).toBeTruthy();
  expect(host.querySelector('a[href="/settings"]')).not.toBeNull();
});
