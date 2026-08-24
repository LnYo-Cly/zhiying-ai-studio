import assert from "node:assert/strict";
import { afterEach, beforeEach, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { promoteCaptureToImageNode } from "./canvas-capture-promote";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";

vi.mock("@/lib/zhiying/library-asset-api", () => ({
  createProjectAsset: vi.fn(async () => ({ assetId: "asset_promoted_1" })),
  uploadProjectAssetFile: vi.fn(async () => ({ fileId: "file_1" })),
}));

const fetchMock = vi.fn(async () => ({ blob: async () => new Blob(["png-bytes"], { type: "image/png" }) }));

function baseWorkflow(projectId = "proj_test"): { workflow: WorkflowDocument; directorId: WorkflowNodeId } {
  const seeded = addWorkflowNode({ ...createEmptyWorkflow(), projectId }, "director", { x: 700, y: 400 });
  assert.ok(seeded.nodeId);
  return { workflow: seeded.workflow, directorId: seeded.nodeId };
}

function captureSetWorkflow() {
  const applied: WorkflowDocument[] = [];
  return {
    applied,
    setWorkflow: (updater: unknown) => {
      applied.push(typeof updater === "function" ? (updater as (c: WorkflowDocument) => WorkflowDocument)(applied.at(-1) as WorkflowDocument) : updater as WorkflowDocument);
    },
  };
}

beforeEach(async () => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
  vi.mocked(createProjectAsset).mockClear();
  vi.mocked(uploadProjectAssetFile).mockClear();
});
afterEach(() => vi.unstubAllGlobals());

test("截图升级：上传资产 → image 节点（assetIds/url/标题）+ result 边回连导演台", async () => {
  const { workflow, directorId } = baseWorkflow();
  const { applied, setWorkflow } = captureSetWorkflow();
  const banners: string[] = [];
  const nodeId = await promoteCaptureToImageNode({
    workflow, setWorkflow, setBanner: (m) => banners.push(m), directorNodeId: directorId,
    capture: { dataUrl: "data:image/png;base64,AAAA", fileName: "机位-俯拍.png" },
  });
  assert.ok(nodeId);
  const next = applied[0];
  const node = next.nodes.find((n) => n.id === nodeId);
  assert.equal(node?.kind, "image");
  assert.equal(node?.status, "success");
  assert.equal(node?.title, "机位-俯拍");
  assert.deepEqual(node?.content?.kind === "image" ? node.content.assetIds : [], ["asset_promoted_1"]);
  assert.equal(node?.content?.kind === "image" ? node.content.url : "", "data:image/png;base64,AAAA");
  const edge = next.edges.find((e) => e.source.nodeId === directorId && e.target.nodeId === nodeId);
  assert.equal(edge?.kind, "result");
  assert.ok(banners.at(-1)?.includes("构图参考节点"));
});

test("上传失败：setBanner 报错并返回 null（不吞）", async () => {
  vi.mocked(uploadProjectAssetFile).mockRejectedValueOnce(new Error("存储不可用"));
  const { workflow, directorId } = baseWorkflow();
  const { applied, setWorkflow } = captureSetWorkflow();
  const banners: string[] = [];
  const nodeId = await promoteCaptureToImageNode({
    workflow, setWorkflow, setBanner: (m) => banners.push(m), directorNodeId: directorId,
    capture: { url: "https://storage/cap.png", fileName: "cap.png" },
  });
  assert.equal(nodeId, null);
  assert.equal(applied.length, 0);
  assert.ok(banners.at(-1)?.includes("上传失败"));
});

test("无有效 projectId：直接报错返回 null，不发起上传", async () => {
  const { workflow, directorId } = baseWorkflow("local-canvas");
  const { applied, setWorkflow } = captureSetWorkflow();
  const banners: string[] = [];
  const nodeId = await promoteCaptureToImageNode({
    workflow, setWorkflow, setBanner: (m) => banners.push(m), directorNodeId: directorId,
    capture: { url: "https://storage/cap.png", fileName: "cap.png" },
  });
  assert.equal(nodeId, null);
  assert.equal(applied.length, 0);
  assert.equal(fetchMock.mock.calls.length, 0);
  assert.ok(banners.at(-1)?.includes("已保存的项目"));
});
