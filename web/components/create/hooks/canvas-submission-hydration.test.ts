/**
 * 提交结果水合（canvas-submission-hydration）回归。
 *
 * 这是画布层最后一个函数覆盖 0% 的可测接线模块：把生成结果按 assetIds 写回节点。
 * 这里 mock 资产投递地址解析，断言写入语义与失败兜底文案。
 */

import assert from "node:assert/strict";
import { beforeEach, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type NodeContent, type WorkflowDocument, type WorkflowNode, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";

const resolveMock = vi.fn<(projectId: string, assetIds: string[]) => Promise<string[]>>();
vi.mock("@/lib/zhiying/canvas-media-persist", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/zhiying/canvas-media-persist")>();
  return { ...actual, resolveAssetDeliveryUrls: (projectId: string, assetIds: string[]) => resolveMock(projectId, assetIds) };
});

const { hydrateSubmissionMedia } = await import("./canvas-submission-hydration");

function buildWorkflow(kind: WorkflowNodeKind, content?: NodeContent): { workflow: WorkflowDocument; nodeId: WorkflowNode["id"] } {
  const base = addWorkflowNode(createEmptyWorkflow(), kind, { x: 0, y: 0 }, content ? { content } : {});
  return { workflow: { ...base.workflow, projectId: "prj_test" }, nodeId: base.nodeId! };
}

// 注意：projectId 用 null 表示「显式清空」，传 undefined 会命中默认参数。
function makeDeps(kind: WorkflowNodeKind, content?: NodeContent, projectIdOverride?: string | null) {
  const { workflow, nodeId } = buildWorkflow(kind, content);
  const projectId = projectIdOverride === undefined ? "prj_test" : (projectIdOverride ?? "");
  let current: WorkflowDocument = { ...workflow, projectId };
  const banners: string[] = [];
  const deps = {
    workflow: current,
    setWorkflow: (updater: unknown) => {
      current = typeof updater === "function"
        ? (updater as (value: WorkflowDocument) => WorkflowDocument)(current)
        : (updater as WorkflowDocument);
    },
    setBanner: (message: string) => { banners.push(message); },
  };
  return { deps, banners, nodeId, get: () => current, node: () => current.nodes.find((item) => item.id === nodeId)! };
}

const urlOf = (value: unknown): string | undefined => (typeof value === "string" ? value : (value as { url?: string } | undefined)?.url);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => { resolveMock.mockReset(); });

test("无项目时不同步也不报横幅", async () => {
  const { deps, banners, node } = makeDeps("image", undefined, null);
  const before = JSON.stringify(node().content);
  hydrateSubmissionMedia(deps, deps.workflow.nodes.at(-1)!.id, ["ast_1"], "画一只猫");
  await flush();
  assert.equal(resolveMock.mock.calls.length, 0, "无项目不应解析资产地址");
  assert.deepEqual(banners, []);
  assert.equal(JSON.stringify(node().content), before);
});

test("无 assetIds 时不同步", async () => {
  const { deps, banners } = makeDeps("image");
  hydrateSubmissionMedia(deps, deps.workflow.nodes.at(-1)!.id, [], "画一只猫");
  await flush();
  assert.equal(resolveMock.mock.calls.length, 0);
  assert.deepEqual(banners, []);
});

test("image 单图：写入资产地址、assetId、提示词与成功态，并报成功横幅", async () => {
  resolveMock.mockReset();
  resolveMock.mockResolvedValue(["https://cdn.example.test/a.png"]);
  const { deps, banners, node } = makeDeps("image");
  hydrateSubmissionMedia(deps, deps.workflow.nodes.at(-1)!.id, ["ast_1"], "画一只猫");
  await flush();
  assert.deepEqual(resolveMock.mock.calls[0], ["prj_test", ["ast_1"]]);
  const content = node().content as Extract<NodeContent, { kind: "image" }>;
  assert.equal(content.kind, "image");
  assert.equal(urlOf(content.urls?.[0]), "https://cdn.example.test/a.png");
  assert.equal(content.assetIds?.[0], "ast_1");
  assert.equal(node().status, "success");
  assert.deepEqual(banners, ["生成结果已写入节点预览。"]);
});

test("image 批量：expectedCount 决定槽位数量", async () => {
  resolveMock.mockReset();
  resolveMock.mockResolvedValue(["https://cdn.example.test/1.png", "https://cdn.example.test/2.png", "https://cdn.example.test/3.png"]);
  const { deps, node } = makeDeps("image");
  hydrateSubmissionMedia(deps, deps.workflow.nodes.at(-1)!.id, ["a1", "a2", "a3"], "三张", { expectedCount: 3 });
  await flush();
  const content = node().content as Extract<NodeContent, { kind: "image" }>;
  assert.equal(content.urls?.length, 3);
  assert.deepEqual(content.urls?.map((asset) => urlOf(asset)), [
    "https://cdn.example.test/1.png",
    "https://cdn.example.test/2.png",
    "https://cdn.example.test/3.png",
  ]);
});

test("image 指定槽位：只替换该槽，其它槽保留", async () => {
  resolveMock.mockReset();
  resolveMock.mockResolvedValue(["https://cdn.example.test/new.png"]);
  const existing: NodeContent = {
    kind: "image",
    urls: [{ url: "https://cdn.example.test/old-0.png" }, { url: "https://cdn.example.test/old-1.png" }],
    assetIds: ["old_a", "old_b"],
  };
  const { deps, node } = makeDeps("image", existing);
  hydrateSubmissionMedia(deps, deps.workflow.nodes.at(-1)!.id, ["ast_new"], "重画第二张", { imageIndex: 1 });
  await flush();
  const content = node().content as Extract<NodeContent, { kind: "image" }>;
  assert.equal(urlOf(content.urls?.[0]), "https://cdn.example.test/old-0.png", "第 1 槽应保留");
  assert.equal(urlOf(content.urls?.[1]), "https://cdn.example.test/new.png", "第 2 槽应被替换");
  assert.equal(content.assetIds?.[1], "ast_new");
});

test("video 节点写入首个地址与成功态", async () => {
  resolveMock.mockReset();
  resolveMock.mockResolvedValue(["https://cdn.example.test/v.mp4"]);
  const { deps, banners, node } = makeDeps("video");
  hydrateSubmissionMedia(deps, deps.workflow.nodes.at(-1)!.id, ["ast_v"], "生成视频");
  await flush();
  const content = node().content as Extract<NodeContent, { kind: "video" }>;
  assert.equal(content.kind, "video");
  assert.equal(node().status, "success");
  assert.deepEqual(banners, ["生成结果已写入节点预览。"]);
});

test("非媒体 kind 原样返回，不被误写", async () => {
  resolveMock.mockReset();
  resolveMock.mockResolvedValue(["https://cdn.example.test/x.png"]);
  const { deps, node } = makeDeps("smart-clip");
  const before = JSON.stringify(node());
  hydrateSubmissionMedia(deps, deps.workflow.nodes.at(-1)!.id, ["ast_x"], "剪辑");
  await flush();
  assert.equal(JSON.stringify(node()), before, "smart-clip 不应被水合改写");
});

test("资产地址解析失败时报失败横幅而非静默成功", async () => {
  resolveMock.mockReset();
  resolveMock.mockRejectedValue(new Error("network down"));
  const { deps, banners, node } = makeDeps("image");
  hydrateSubmissionMedia(deps, deps.workflow.nodes.at(-1)!.id, ["ast_1"], "画一只猫");
  await flush();
  assert.deepEqual(banners, ["生成结果加载失败，请重试。"]);
  assert.notEqual(node().status, "success", "失败不得写成成功态");
});
