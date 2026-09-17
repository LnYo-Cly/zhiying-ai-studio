/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import type { WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { AssetboardPanel } from "./assetboard-panel";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const workflow: WorkflowDocument = {
  schemaVersion: 1,
  projectId: "project_1",
  title: "测试画布",
  prompt: "",
  updatedAt: "",
  nodes: [{
    id: "node_text" as WorkflowNodeId,
    kind: "text",
    title: "开场旁白",
    subtitle: "",
    summary: "",
    detail: "",
    tags: [],
    metrics: [],
    actions: [],
    preview: { kind: "text", assets: [] },
    box: { x: 100, y: 100, width: 320, height: 240 },
    status: "default",
    config: {},
  } as WorkflowNode],
  edges: [],
};

const library: AssetLibrary = { schemaVersion: 1, projectId: "project_1", updatedAt: "", referenceImages: [], characters: [], scenes: [], storyboardShots: [] };

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("双页签装配画布与资产内容，并把定位动作传给宿主", () => {
  const onLocateNode = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(<AssetboardPanel workflow={workflow} library={library} selectedNodeId={null} onLocateNode={onLocateNode} onRenameNode={() => {}} onDuplicateNode={() => {}} />));

  act(() => host?.querySelector<HTMLButtonElement>('[aria-label="定位到节点：开场旁白"]')?.click());
  expect(onLocateNode).toHaveBeenCalledWith("node_text");

  const assetTab = Array.from(host?.querySelectorAll<HTMLButtonElement>('[data-slot="tabs-trigger"]') ?? []).find((button) => button.textContent?.includes("资产"));
  act(() => assetTab?.click());
  expect(host?.querySelector('[data-assetboard-assets-tab]')).toBeTruthy();
  expect(host?.querySelector('[aria-label="资产域"] button:nth-child(2)')?.hasAttribute("disabled")).toBe(true);
});

test("窄轨直达：defaultTab 定初值，面板内切 tab 同步父级", () => {
  const onTabChange = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(<AssetboardPanel workflow={workflow} library={library} selectedNodeId={null} onLocateNode={() => {}} onRenameNode={() => {}} onDuplicateNode={() => {}} defaultTab="assets" onTabChange={onTabChange} />));

  expect(host?.querySelector('[data-assetboard-assets-tab]')).toBeTruthy();

  const canvasTab = Array.from(host?.querySelectorAll<HTMLButtonElement>('[data-slot="tabs-trigger"]') ?? []).find((button) => button.textContent?.includes("画布"));
  act(() => canvasTab?.click());
  expect(onTabChange).toHaveBeenCalledWith("canvas");
});
