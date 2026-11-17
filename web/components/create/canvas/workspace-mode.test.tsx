/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";

import { createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import type { CanvasAppearance } from "../hooks/use-canvas-appearance";
import { CanvasToolbar, type CanvasToolbarProps } from "./canvas-toolbar";
import { SIMPLE_MODE_HIDDEN_TOOLS, WORKSPACE_MODE_STORAGE_KEY, useWorkspaceMode } from "./use-workspace-mode";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => { window.localStorage.clear(); });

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

function ModeHarness() {
  const workspace = useWorkspaceMode();
  return <button type="button" data-mode={workspace.mode} onClick={workspace.toggleMode}>{workspace.mode}</button>;
}

function mode(host: HTMLElement) {
  return host.querySelector<HTMLElement>("[data-mode]")!.dataset.mode;
}

test("默认专业模式（老用户界面不变）", () => {
  expect(mode(render(<ModeHarness />))).toBe("pro");
});

test("切换到简洁模式后写入 localStorage", () => {
  const host = render(<ModeHarness />);
  act(() => host.querySelector<HTMLButtonElement>("button")!.click());
  expect(mode(host)).toBe("simple");
  expect(window.localStorage.getItem(WORKSPACE_MODE_STORAGE_KEY)).toBe("simple");
});

test("挂载后读回存量选择；非法存量回落专业模式", () => {
  window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, "simple");
  expect(mode(render(<ModeHarness />))).toBe("simple");
  act(() => root?.unmount());
  window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, "verbose");
  expect(mode(render(<ModeHarness />))).toBe("pro");
});

function toolbarProps(overrides: Partial<CanvasToolbarProps> = {}): CanvasToolbarProps {
  return {
    visibleNodes: [], selectedNodeId: null, miniMapOpen: true, zoomMenuOpen: false, panel: null,
    hideEdges: false, gridSnap: false, moveToolActive: false, zoom: 1, zoomInputValue: "100%",
    onZoomStep: () => {}, onFitCanvas: () => {}, miniMapWidth: 160, miniMapHeight: 120,
    projection: { worldLeft: 0, worldTop: 0, worldWidth: 100, worldHeight: 100, maskPath: "" },
    miniMapSvgRef: { current: null }, miniMapMaskRef: { current: null }, miniMapDraggingRef: { current: null },
    statusLine: "", bannerAction: null, showStatusLine: false,
    organizeConfirm: { open: false, onRestore: () => {}, onKeep: () => {} },
    onOrganize: () => {}, onToggleMiniMap: () => {}, onToggleHideEdges: () => {}, onToggleGridSnap: () => {},
    onToggleZoomMenu: () => {}, onZoomInputChange: () => {}, onCommitZoomInput: () => {},
    onZoomIn: () => {}, onZoomOut: () => {}, onFit: () => {}, onSetZoomPreset: () => {},
    onOpenAdd: () => {}, onToggleMoveTool: () => {}, onOpenAssets: () => {}, onOpenPanel: () => {},
    onShowTutorial: () => {}, onClosePanel: () => {}, onUndo: () => {}, onRedo: () => {},
    canUndo: false, canRedo: false, hasSelection: false, onDeleteSelected: () => {},
    appearance: { theme: "dark", resolvedTheme: "dark", skin: "graphite", grid: "dot", surfaceTone: "default", resultLayout: "spread" }, onAppearanceChange: () => {},
    onMiniMapPointerDown: () => {}, onMiniMapPointerMove: () => {}, onMiniMapPointerUp: () => {},
    workflow: createEmptyWorkflow(), tasksOpen: false, onTasksOpenChange: () => {}, onLocateNode: () => {},
    focusActive: false, canFocus: true, onToggleFocus: () => {},
    ...overrides,
  };
}

test("简洁模式不渲染白名单控件与小地图细节层，切回专业模式恢复", () => {
  const host = render(<CanvasToolbar {...toolbarProps()} />);
  for (const id of SIMPLE_MODE_HIDDEN_TOOLS) expect(host.querySelector(`[data-dock-item="${id}"]`), id).toBeTruthy();
  expect(host.querySelector('[aria-label="画布小地图"]')).toBeTruthy();

  act(() => host.querySelector<HTMLButtonElement>('[aria-label="切换为简洁模式"]')!.click());

  for (const id of SIMPLE_MODE_HIDDEN_TOOLS) expect(host.querySelector(`[data-dock-item="${id}"]`), id).toBeNull();
  expect(host.querySelector('[aria-label="画布小地图"]')).toBeNull();
  // 新手第一步要用的控件仍在（zoom 胶囊不是 DockMagnifyItem，按 data-zoom-pill 认）。
  for (const id of ["add", "hand", "assets"]) expect(host.querySelector(`[data-dock-item="${id}"]`), id).toBeTruthy();
  expect(host.querySelector("[data-zoom-pill]")).toBeTruthy();
  // 专注按钮不被简洁模式收走（它是降认知负担的入口，不是专业参数）。
  expect(host.querySelector('[data-dock-item="focus"]')).toBeTruthy();

  act(() => host.querySelector<HTMLButtonElement>('[aria-label="切换为专业模式"]')!.click());
  for (const id of SIMPLE_MODE_HIDDEN_TOOLS) expect(host.querySelector(`[data-dock-item="${id}"]`), id).toBeTruthy();
});

test("画布外观弹层提供明暗/皮肤/当前模式的底色/网格/批量排布", () => {
  const patches: Partial<CanvasAppearance>[] = [];
  const host = render(<CanvasToolbar {...toolbarProps({ onAppearanceChange: (patch) => patches.push(patch) })} />);

  act(() => host.querySelector<HTMLButtonElement>('[aria-label="画布外观"]')!.click());
  const panel = document.querySelector<HTMLElement>("[data-appearance-panel]")!;
  expect(panel.textContent).toContain("水墨宣纸");
  expect(panel.textContent).toContain("青瓷云观");
  // 深色模式给的是深色底色阶（深墨/石青），不含浅色专属的暖白。
  expect(panel.textContent).toContain("深墨");
  expect(panel.textContent).toContain("石青");
  expect(panel.textContent).not.toContain("柔白");
  expect(panel.textContent).toContain("批量结果排布");

  const click = (label: string) => {
    const button = Array.from(panel.querySelectorAll("button")).find((item) => item.textContent?.includes(label));
    expect(button, label).toBeTruthy();
    act(() => button!.click());
  };
  click("水墨宣纸");
  click("石青");
  click("折叠堆叠");

  expect(patches).toContainEqual({ skin: "ink" });
  expect(patches).toContainEqual({ surfaceTone: "slate" });
  expect(patches).toContainEqual({ resultLayout: "pile" });
});
