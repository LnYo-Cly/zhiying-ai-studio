/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { CanvasRail } from "./canvas-rail";
import type { WorkspaceView } from "../workspace-shell";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

const defaults = {
  leftOpen: false,
  panel: null,
  agentOpen: false,
  moveToolActive: false,
  canUndo: false,
  canRedo: false,
};
const noop = () => {};

const render = (view: WorkspaceView, overrides: Partial<Parameters<typeof CanvasRail>[0]> = {}) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const props = {
    view,
    ...defaults,
    onOpenTab: vi.fn(),
    onOpenPanel: vi.fn(),
    onClosePanel: noop,
    onToggleAgent: vi.fn(),
    onShowTutorial: noop,
    onToggleMoveTool: noop,
    onUndo: noop,
    onRedo: noop,
    ...overrides,
  };
  act(() => root?.render(<CanvasRail {...props} />));
  return props;
};

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("工作流视图窄轨：面板 tab + 画布工具 + Agent 开关", () => {
  const props = render("workflow");
  act(() => host?.querySelector<HTMLButtonElement>('[aria-label="画布"]')?.click());
  expect(props.onOpenTab).toHaveBeenCalledWith("canvas");
  act(() => host?.querySelector<HTMLButtonElement>('[aria-label="资产"]')?.click());
  expect(props.onOpenTab).toHaveBeenCalledWith("assets");
  expect(host?.querySelector('[aria-label="切换到抓手工具"]')).not.toBeNull();
  expect(host?.querySelector('[aria-label="历史记录"]')).not.toBeNull();
  act(() => host?.querySelector<HTMLButtonElement>('[aria-label="展开 Agent 面板"]')?.click());
  expect(props.onToggleAgent).toHaveBeenCalled();
});

test("worldbook 视图：世界书入口 + Agent，无画布工具", () => {
  render("worldbook");
  expect(host?.querySelector('[aria-label="世界书"]')).not.toBeNull();
  expect(host?.querySelector('[aria-label="展开 Agent 面板"]')).not.toBeNull();
  expect(host?.querySelector('[aria-label="切换到抓手工具"]')).toBeNull();
});

test("剪辑视图：不显示画布专属工具", () => {
  render("editing");
  expect(host?.querySelector('[aria-label="资产"]')).not.toBeNull();
  expect(host?.querySelector('[aria-label="切换到抓手工具"]')).toBeNull();
  expect(host?.querySelector('[aria-label="展开 Agent 面板"]')).not.toBeNull();
});
