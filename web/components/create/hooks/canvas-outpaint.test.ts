// @vitest-environment jsdom
import assert from "node:assert/strict";
import { beforeEach, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import { loadImage } from "@/lib/zhiying/outpaint-compose";
import { submitInpaintGeneration } from "../canvas/run-selection-generation";
import { attachOutpaintListener } from "./canvas-outpaint-actions";

vi.mock("@/lib/zhiying/library-asset-api", () => ({
  createProjectAsset: vi.fn(),
  uploadProjectAssetFile: vi.fn(async () => ({ fileId: "file_1" })),
}));
vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  listComposerModels: vi.fn(),
}));
vi.mock("@/lib/zhiying/outpaint-compose", () => ({
  loadImage: vi.fn(),
  composeOutpaint: vi.fn(async () => ({ sourceBlob: new Blob(["s"]), maskBlob: new Blob(["m"]) })),
  outpaintLayout: vi.fn(() => ({ target: { width: 1280, height: 720 }, sourceRect: { x: 0, y: 0, w: 1280, h: 720 } })),
  outpaintRatio: vi.fn(() => "16:9"),
}));
vi.mock("../canvas/run-selection-generation", () => ({
  submitInpaintGeneration: vi.fn(async () => undefined),
}));

function imageWorkflow(): { workflow: WorkflowDocument; nodeId: WorkflowNodeId } {
  const seeded = addWorkflowNode({ ...createEmptyWorkflow(), projectId: "proj_test" }, "image", { x: 0, y: 0 });
  assert.ok(seeded.nodeId);
  const workflow = {
    ...seeded.workflow,
    nodes: seeded.workflow.nodes.map((node) => node.id === seeded.nodeId
      ? { ...node, content: { kind: "image" as const, url: "https://storage/shot.png" } }
      : node),
  };
  return { workflow, nodeId: seeded.nodeId };
}

function harness(workflow: WorkflowDocument) {
  const banners: string[] = [];
  const applied: WorkflowDocument[] = [];
  const detach = attachOutpaintListener({
    workflow,
    setBanner: (message) => banners.push(message),
    setWorkflow: (updater) => {
      applied.push(typeof updater === "function"
        ? (updater as (current: WorkflowDocument) => WorkflowDocument)(applied.at(-1) ?? workflow)
        : updater as WorkflowDocument);
    },
    applyComposerSubmission: vi.fn(),
  });
  return { banners, applied, detach };
}

beforeEach(() => {
  vi.mocked(loadImage).mockClear().mockResolvedValue({ naturalWidth: 1280, naturalHeight: 720 } as HTMLImageElement);
  vi.mocked(createProjectAsset)
    .mockReset()
    .mockResolvedValueOnce({ assetId: "asset_src" } as Awaited<ReturnType<typeof createProjectAsset>>)
    .mockResolvedValueOnce({ assetId: "asset_mask" } as Awaited<ReturnType<typeof createProjectAsset>>);
  vi.mocked(uploadProjectAssetFile).mockClear();
  vi.mocked(listComposerModels).mockReset().mockResolvedValue([
    { id: "gpt-image-1", enabled: true } as Awaited<ReturnType<typeof listComposerModels>>[number],
  ]);
  vi.mocked(submitInpaintGeneration).mockClear();
});

test("扩图：双资产上传 → gpt-image 优先提交 edits（ratio/label/编辑意图）", async () => {
  const { workflow, nodeId } = imageWorkflow();
  const { banners, applied, detach } = harness(workflow);
  window.dispatchEvent(new CustomEvent("zhiying:canvas-outpaint", { detail: { nodeId, mode: "16:9" } }));
  await vi.waitFor(() => assert.equal(vi.mocked(submitInpaintGeneration).mock.calls.length, 1));
  detach();

  assert.equal(vi.mocked(createProjectAsset).mock.calls.length, 2);
  assert.deepEqual(vi.mocked(createProjectAsset).mock.calls[0][1].metadata, { role: "outpaint-source", sourceNodeId: nodeId });
  assert.deepEqual(vi.mocked(createProjectAsset).mock.calls[1][1].metadata, { role: "outpaint-mask", sourceNodeId: nodeId });
  assert.deepEqual(
    vi.mocked(uploadProjectAssetFile).mock.calls.map((call) => call[3]),
    ["outpaint-source.png", "outpaint-mask.png"],
  );

  const submitInput = vi.mocked(submitInpaintGeneration).mock.calls[0][1];
  assert.equal(submitInput.sourceAssetId, "asset_src");
  assert.equal(submitInput.maskAssetId, "asset_mask");
  assert.equal(submitInput.ratio, "16:9");
  assert.equal(submitInput.modelId, "gpt-image-1");
  assert.equal(submitInput.label, "扩图");
  assert.ok(submitInput.prompt?.includes("扩展画面边界"));
  // 编辑意图：节点 config.sourceAssetIds 指向扩图源图
  const next = applied.at(-1);
  const node = next?.nodes.find((item) => item.id === nodeId);
  assert.deepEqual((node?.config as { sourceAssetIds?: string[] }).sourceAssetIds, ["asset_src"]);
  assert.equal(banners.length, 0);
});

test("G8 降级：无 gpt-image 模型时照常提交并提示效果不保证", async () => {
  vi.mocked(listComposerModels).mockResolvedValue([
    { id: "seedream-4", enabled: true } as Awaited<ReturnType<typeof listComposerModels>>[number],
  ]);
  const { workflow, nodeId } = imageWorkflow();
  const { banners, detach } = harness(workflow);
  window.dispatchEvent(new CustomEvent("zhiying:canvas-outpaint", { detail: { nodeId, mode: "expand-4" } }));
  await vi.waitFor(() => assert.equal(vi.mocked(submitInpaintGeneration).mock.calls.length, 1));
  detach();
  const submitInput = vi.mocked(submitInpaintGeneration).mock.calls[0][1];
  assert.equal(submitInput.modelId, undefined);
  assert.ok(submitInput.label?.includes("效果不保证"));
  assert.equal(banners.length, 0);
});

test("图加载失败：banner 报错，不上传不提交", async () => {
  vi.mocked(loadImage).mockRejectedValue(new Error("图片加载失败（跨源或格式不支持）"));
  const { workflow, nodeId } = imageWorkflow();
  const { banners, detach } = harness(workflow);
  window.dispatchEvent(new CustomEvent("zhiying:canvas-outpaint", { detail: { nodeId, mode: "16:9" } }));
  await vi.waitFor(() => assert.ok(banners.length));
  detach();
  assert.ok(banners[0].includes("扩图失败"));
  assert.equal(vi.mocked(createProjectAsset).mock.calls.length, 0);
  assert.equal(vi.mocked(submitInpaintGeneration).mock.calls.length, 0);
});

test("无图片节点 / 未保存项目：直接 banner，不进入合成", async () => {
  const seeded = addWorkflowNode({ ...createEmptyWorkflow(), projectId: "proj_test" }, "text", { x: 0, y: 0 });
  assert.ok(seeded.nodeId);
  const { banners, detach } = harness(seeded.workflow);
  window.dispatchEvent(new CustomEvent("zhiying:canvas-outpaint", { detail: { nodeId: seeded.nodeId, mode: "16:9" } }));
  await vi.waitFor(() => assert.ok(banners.length));
  detach();
  assert.ok(banners[0].includes("扩图失败：节点没有图片"));
  assert.equal(vi.mocked(loadImage).mock.calls.length, 0);
});
