/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { AssetboardCanvasTab, getCanvasNodeGroups } from "./assetboard-canvas-tab";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const node = (id: string, kind: WorkflowNode["kind"], title: string, summary = "") => ({
  id: id as WorkflowNodeId,
  kind,
  title,
  subtitle: "",
  summary,
  detail: "",
  tags: [],
  metrics: [],
  actions: [],
  preview: { kind: "image" as const, assets: [] },
  box: { x: 0, y: 0, width: 320, height: 240 },
  status: "default" as const,
  config: {},
} as WorkflowNode);

const workflow = (nodes: WorkflowNode[]): WorkflowDocument => ({
  schemaVersion: 1,
  projectId: "project_1",
  title: "测试画布",
  prompt: "",
  updatedAt: "",
  nodes,
  edges: [],
});

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("节点按类型分组，并同时支持类型筛选与标题/摘要搜索", () => {
  const groups = getCanvasNodeGroups(workflow([
    node("node_text", "text", "分镜提示词", "雨夜对白"),
    node("node_image", "image", "风格参考", "霓虹街景"),
    { ...node("node_hidden", "text", "入口"), visible: false },
  ]), "all", "雨夜");
  expect(groups.map((group) => group.kind)).toEqual(["text"]);
  expect(groups[0]?.nodes.map((item) => item.title)).toEqual(["分镜提示词"]);
  expect(getCanvasNodeGroups(workflow([
    node("node_text", "text", "分镜提示词"),
    node("node_image", "image", "风格参考"),
  ]), "image", "").map((group) => group.kind)).toEqual(["image"]);
});

test("定位按钮回传节点 id，底栏计数反映筛选后的节点数", () => {
  const onLocate = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(
    <AssetboardCanvasTab
      workflow={workflow([node("node_text", "text", "分镜提示词"), node("node_image", "image", "风格参考")])}
      selectedNodeId={null}
      query="风格"
      onQueryChange={() => {}}
      onLocateNode={onLocate}
      onRenameNode={() => {}}
      onDuplicateNode={() => {}}
    />,
  ));
  act(() => host?.querySelector<HTMLButtonElement>('[aria-label="定位到节点：风格参考"]')?.click());
  expect(onLocate).toHaveBeenCalledWith("node_image");
  expect(host?.textContent).toContain("共 1 节点");
  expect(host?.querySelector('[data-canvas-node-row="node_text"]')).toBeNull();
});

test("更多操作菜单提供重命名和复制", async () => {
  const onRename = vi.fn();
  const onDuplicate = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(
    <AssetboardCanvasTab
      workflow={workflow([node("node_text", "text", "分镜提示词")])}
      selectedNodeId={null}
      query=""
      onQueryChange={() => {}}
      onLocateNode={() => {}}
      onRenameNode={onRename}
      onDuplicateNode={onDuplicate}
    />,
  ));
  const more = host.querySelector<HTMLButtonElement>('[aria-label="更多操作：分镜提示词"]');
  expect(more).toBeTruthy();
  await act(async () => {
    more?.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    more?.click();
  });
  const duplicate = document.body.querySelector<HTMLElement>('[data-slot="dropdown-menu-item"]');
  expect(duplicate?.textContent).toContain("重命名");
  await act(async () => {
    const item = Array.from(document.body.querySelectorAll<HTMLElement>('[data-slot="dropdown-menu-item"]')).find((candidate) => candidate.textContent?.includes("复制"));
    item?.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    item?.click();
  });
  expect(onDuplicate).toHaveBeenCalledWith("node_text");
});

test("更多操作菜单可发送给 Agent，菜单挂载归属标记", async () => {
  const onSendToAgent = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(
    <AssetboardCanvasTab
      workflow={workflow([node("node_text", "text", "分镜提示词")])}
      selectedNodeId={null}
      query=""
      onQueryChange={() => {}}
      onLocateNode={() => {}}
      onRenameNode={() => {}}
      onDuplicateNode={() => {}}
      onSendToAgent={onSendToAgent}
    />,
  ));
  const more = host.querySelector<HTMLButtonElement>('[aria-label="更多操作：分镜提示词"]');
  await act(async () => {
    more?.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    more?.click();
  });
  const menu = document.body.querySelector<HTMLElement>('[data-left-panel-overlay]');
  expect(menu).toBeTruthy();
  await act(async () => {
    const item = Array.from(document.body.querySelectorAll<HTMLElement>('[data-slot="dropdown-menu-item"]')).find((candidate) => candidate.textContent?.includes("发送给 Agent"));
    item?.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    item?.click();
  });
  expect(onSendToAgent).toHaveBeenCalledWith("node_text");
});
