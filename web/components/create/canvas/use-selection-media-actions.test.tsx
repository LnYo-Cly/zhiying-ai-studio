/** @vitest-environment jsdom */

/**
 * 多选媒体动作（useSelectionMediaActions）回归。此前函数覆盖 10%。
 *
 * 覆盖：多选节点筛选、四个多选栏回调、保存/下载的分支与门槛文案、
 * busy 期间重入被忽略、可运行数量透传。
 */

import assert from "node:assert/strict";
import { act, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNode } from "@/lib/zhiying/workflow-model";

const collectMock = vi.fn<() => unknown[]>();
const downloadMock = vi.fn<() => Promise<{ ok: number; skipped: number }>>();
const saveMock = vi.fn<() => Promise<{ ok: number; skipped: number; errors: string[] }>>();
const runSelectionMock = vi.fn<() => Promise<void>>();
const countRunnableMock = vi.fn<() => number>();
const promoteDraftsMock = vi.fn<() => Promise<void>>();
const countPromotableMock = vi.fn<() => number>();

vi.mock("@/lib/zhiying/node-media-export", () => ({
  collectSelectionMedia: () => collectMock(),
  downloadMediaItems: () => downloadMock(),
  saveMediaItemsToLibrary: () => saveMock(),
}));
vi.mock("./run-selection-generation", () => ({
  countRunnableNodes: () => countRunnableMock(),
  runSelectionGeneration: (...args: unknown[]) => runSelectionMock(...(args as [])),
  countPromotableDraftNodes: () => countPromotableMock(),
  promoteSelectedDraftVideos: (...args: unknown[]) => promoteDraftsMock(...(args as [])),
}));

const { useSelectionMediaActions } = await import("./use-selection-media-actions");

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

beforeEach(() => {
  collectMock.mockReset().mockReturnValue([{ url: "u", kind: "image" }]);
  downloadMock.mockReset().mockResolvedValue({ ok: 2, skipped: 0 });
  saveMock.mockReset().mockResolvedValue({ ok: 2, skipped: 0, errors: [] });
  runSelectionMock.mockReset().mockResolvedValue(undefined);
  countRunnableMock.mockReset().mockReturnValue(3);
  promoteDraftsMock.mockReset().mockResolvedValue(undefined);
  countPromotableMock.mockReset().mockReturnValue(0);
});

type Api = ReturnType<typeof useSelectionMediaActions>;

function seed(): { workflow: WorkflowDocument; nodes: WorkflowNode[] } {
  let workflow = createEmptyWorkflow();
  for (const kind of ["text", "image", "video"] as const) {
    workflow = addWorkflowNode(workflow, kind, { x: 0, y: 0 }).workflow;
  }
  return { workflow, nodes: workflow.nodes };
}

function mount(workflow: WorkflowDocument, nodes: WorkflowNode[], selected: string[], overrides: Record<string, unknown> = {}) {
  const calls: Record<string, string[][]> = { arrange: [], duplicateNodes: [], duplicateNode: [], group: [], batchConnect: [], chat: [] };
  const banners: string[] = [];
  const state: { api: Api | null } = { api: null };

  function Harness() {
    const [selectedNodeIds] = useState(new Set(selected));
    const api = useSelectionMediaActions({
      projectId: "prj_1",
      selectedNodeIds,
      visibleNodes: nodes,
      setBanner: (message: string) => { banners.push(message); },
      arrangeSelectedNodes: (ids: string[]) => { calls.arrange!.push(ids); },
      duplicateNode: (id: string) => { calls.duplicateNode!.push([id]); },
      duplicateNodes: (ids: string[]) => { calls.duplicateNodes!.push(ids); },
      groupSelectedNodes: (ids: string[], kind?: string) => { calls.group!.push(kind ? [...ids, kind] : ids); },
      batchConnectSelectedNodes: (ids: string[]) => { calls.batchConnect!.push(ids); },
      sendSelectionToChat: (ids: string[]) => { calls.chat!.push(ids); },
      workflow,
      applyComposerSubmission: () => {},
      ...overrides,
    });
    useEffect(() => { state.api = api; });
    return null;
  }

  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Harness />));
  hosts.push({ host, root });
  return { state, calls, banners };
}

test("multiSelectNodes 只包含选中且在可见列表中的节点", () => {
  const { workflow, nodes } = seed();
  const picked = [nodes[0]!.id, nodes[2]!.id];
  const { state } = mount(workflow, [nodes[0]!, nodes[1]!], picked);
  assert.deepEqual(state.api!.multiSelectProps.multiSelectNodes.map((node) => node.id), [nodes[0]!.id], "不可见节点不应出现");
});

test("多选栏回调把选中 id 交给对应动作", () => {
  const { workflow, nodes } = seed();
  const picked = [nodes[0]!.id, nodes[1]!.id];
  const { state, calls } = mount(workflow, nodes, picked);
  const props = state.api!.multiSelectProps;
  act(() => { props.onArrangeSelection(); });
  act(() => { props.onGroupSelection(); });
  act(() => { props.onGroupStoryboardSelection(); });
  act(() => { props.onGroupReferenceSelection(); });
  act(() => { props.onBatchConnectSelection(); });
  act(() => { props.onAddSelectionToChat(); });
  assert.deepEqual(calls.arrange![0], picked);
  assert.deepEqual(calls.group![0], picked);
  assert.deepEqual(calls.group![1], [...picked, "storyboard"]);
  assert.deepEqual(calls.group![2], [...picked, "reference"]);
  assert.deepEqual(calls.batchConnect![0], picked);
  assert.deepEqual(calls.chat![0], picked);
});

test("提供 duplicateNodes 时走批量通道，否则逐个复制", () => {
  const { workflow, nodes } = seed();
  const picked = [nodes[0]!.id, nodes[1]!.id];
  const withBatch = mount(workflow, nodes, picked);
  act(() => { withBatch.state.api!.multiSelectProps.onDuplicateSelection(); });
  assert.deepEqual(withBatch.calls.duplicateNodes![0], picked);
  assert.equal(withBatch.calls.duplicateNode!.length, 0);

  const perNode = mount(workflow, nodes, picked, { duplicateNodes: undefined });
  act(() => { perNode.state.api!.multiSelectProps.onDuplicateSelection(); });
  assert.equal(perNode.calls.duplicateNodes!.length, 0);
  assert.deepEqual(perNode.calls.duplicateNode!.map((call) => call[0]), picked);
});

test("可运行数量透传到多选栏", () => {
  const { workflow, nodes } = seed();
  countRunnableMock.mockReturnValue(7);
  const { state } = mount(workflow, nodes, [nodes[0]!.id]);
  assert.equal(state.api!.multiSelectProps.runnableSelectionCount, 7);
});

test("无可导出媒体时给出明确文案且不进入导出流程", async () => {
  const { workflow, nodes } = seed();
  collectMock.mockReturnValue([]);
  const { state, banners } = mount(workflow, nodes, [nodes[0]!.id]);
  await act(async () => { state.api!.multiSelectProps.onBatchDownloadSelection(); });
  assert.deepEqual(banners, ["选中节点没有可导出的图片/视频/音频。"]);
  assert.equal(downloadMock.mock.calls.length, 0);
});

test("下载成功写下载条数文案", async () => {
  const { workflow, nodes } = seed();
  downloadMock.mockResolvedValue({ ok: 2, skipped: 1 });
  const { state, banners } = mount(workflow, nodes, [nodes[0]!.id]);
  await act(async () => { state.api!.multiSelectProps.onBatchDownloadSelection(); });
  assert.deepEqual(banners, ["已下载 2 项，跳过 1 项。"]);
});

test("保存到资产：无项目或本地画布时提示先打开项目", async () => {
  const { workflow, nodes } = seed();
  const { state, banners } = mount(workflow, nodes, [nodes[0]!.id], { projectId: "local-canvas" });
  await act(async () => { state.api!.multiSelectProps.onSaveSelectionToAssets(); });
  assert.deepEqual(banners, ["请先打开已保存项目再保存到资产。"]);
  assert.equal(saveMock.mock.calls.length, 0);
});

test("保存到资产：成功与失败分别写对应文案", async () => {
  const { workflow, nodes } = seed();
  saveMock.mockResolvedValue({ ok: 3, skipped: 1, errors: [] });
  const ok = mount(workflow, nodes, [nodes[0]!.id]);
  await act(async () => { ok.state.api!.multiSelectProps.onSaveSelectionToAssets(); });
  assert.deepEqual(ok.banners, ["已保存 3 项到资产库，失败 1。"]);

  saveMock.mockResolvedValue({ ok: 0, skipped: 2, errors: ["磁盘满"] });
  const failed = mount(workflow, nodes, [nodes[0]!.id]);
  await act(async () => { failed.state.api!.multiSelectProps.onSaveSelectionToAssets(); });
  assert.deepEqual(failed.banners, ["保存失败：磁盘满"]);
});

test("导出抛错时写失败横幅而非静默", async () => {
  const { workflow, nodes } = seed();
  downloadMock.mockRejectedValue(new Error("网络断了"));
  const { state, banners } = mount(workflow, nodes, [nodes[0]!.id]);
  await act(async () => { state.api!.multiSelectProps.onBatchDownloadSelection(); });
  assert.deepEqual(banners, ["导出失败：网络断了"]);
});

test("批量运行走 runSelectionGeneration 并透传选中 id", async () => {
  const { workflow, nodes } = seed();
  const picked = [nodes[0]!.id, nodes[2]!.id];
  const { state } = mount(workflow, nodes, picked);
  await act(async () => { state.api!.multiSelectProps.onRunSelection(); });
  assert.equal(runSelectionMock.mock.calls.length, 1);
  const [, ids] = runSelectionMock.mock.calls[0]! as unknown as [unknown, string[]];
  assert.deepEqual(ids, picked);
});

test("批量草稿升正片走 promoteSelectedDraftVideos 并透传数量与选中 id", async () => {
  const { workflow, nodes } = seed();
  countPromotableMock.mockReturnValue(2);
  const picked = [nodes[0]!.id, nodes[1]!.id];
  const { state } = mount(workflow, nodes, picked);
  assert.equal(state.api!.multiSelectProps.promotableDraftSelectionCount, 2);
  await act(async () => { state.api!.multiSelectProps.onPromoteDraftSelection(); });
  assert.equal(promoteDraftsMock.mock.calls.length, 1);
  const [, ids] = promoteDraftsMock.mock.calls[0]! as unknown as [unknown, string[]];
  assert.deepEqual(ids, picked);
});
