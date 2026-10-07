/** @vitest-environment jsdom */
// 查看节点动作监听：view-create 派生+连线、view-node-patch 合并、
// colorgrade-commit/panorama-capture 产出真实 image 载荷、transform 分发、死链剥除。
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  addWorkflowNode,
  connectWorkflowNodes,
  createEmptyWorkflow,
  type WorkflowDocument,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { attachImageViewNodeListeners } from "./image-view-node-actions";
import type { ImageViewNodeData } from "./image-view-node-data";

vi.mock("./image-transform-render", () => ({
  loadImage: vi.fn(async () => ({ naturalWidth: 400, naturalHeight: 200 })),
  renderCropBlob: vi.fn(async () => new Blob(["crop"], { type: "image/png" })),
  renderResizeBlob: vi.fn(async () => new Blob(["resize"], { type: "image/png" })),
  renderGridTileBlobs: vi.fn(async () => [new Blob(["g1"], { type: "image/png" }), new Blob(["g2"], { type: "image/png" }), new Blob(["g3"], { type: "image/png" }), new Blob(["g4"], { type: "image/png" })]),
  renderAnnotateBlob: vi.fn(async () => new Blob(["ann"], { type: "image/png" })),
  renderColorgradeBlob: vi.fn(async () => new Blob(["grade"], { type: "image/png" })),
  renderPanoramaCaptureBlob: vi.fn(async () => new Blob(["pano"], { type: "image/png" })),
  blobToPngFile: vi.fn((blob: Blob, name: string) => new File([blob], name, { type: "image/png" })),
  canvasToBlob: vi.fn(),
}));

function fixture() {
  let workflow = createEmptyWorkflow();
  workflow = { ...workflow, projectId: "local-canvas" };
  const img = addWorkflowNode(workflow, "image", { x: 0, y: 0 }, {
    title: "源图",
    status: "success",
    content: { kind: "image", url: "https://cdn/a.png", urls: ["https://cdn/a.png"] },
  });
  workflow = img.workflow;
  const banners: string[] = [];
  const deps = {
    workflow,
    setBanner: (m: string) => banners.push(m),
    setWorkflow: (updater: unknown) => {
      workflow = typeof updater === "function" ? (updater as (w: WorkflowDocument) => WorkflowDocument)(workflow) : (updater as WorkflowDocument);
    },
  };
  const dispatch = (type: string, detail: unknown) =>
    window.dispatchEvent(new CustomEvent(type, { detail }));
  const find = (id: WorkflowNodeId | string | undefined) => workflow.nodes.find((n) => n.id === id);
  const findByKind = (kind: string) => workflow.nodes.find((n) => n.kind === kind);
  return { deps, banners, dispatch, find, findByKind, imgNodeId: img.nodeId!, getWorkflow: () => workflow };
}

describe("attachImageViewNodeListeners", () => {
  let detach: (() => void) | undefined;
  beforeEach(() => {
    // jsdom 无 URL.createObjectURL：本地画布路径用它产 blob 预览 URL。
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = () => "blob:mock-output";
  });
  afterEach(() => { detach?.(); detach = undefined; });

  test("挂载即物化入边（panorama 节点拿到上游图）", () => {
    const f = fixture();
    const pano = addWorkflowNode(f.getWorkflow(), "panorama", { x: 300, y: 0 }, { title: "全景", content: { kind: "panorama" } });
    f.deps.setWorkflow(connectWorkflowNodes(pano.workflow, f.imgNodeId, pano.nodeId!).workflow);
    f.deps.workflow = f.getWorkflow();
    detach = attachImageViewNodeListeners({ ...f.deps, workflow: f.getWorkflow() });
    const node = f.find(pano.nodeId!)!;
    const data = (node.content as { data?: ImageViewNodeData }).data;
    expect(data?.sourceUrls).toEqual(["https://cdn/a.png"]);
  });

  test("view-create 派生 colorgrade 节点并连 reference 边", () => {
    const f = fixture();
    detach = attachImageViewNodeListeners(f.deps);
    f.dispatch("zhiying:view-node-create", { nodeId: f.imgNodeId, kind: "colorgrade" });
    const node = f.findByKind("colorgrade");
    expect(node).toBeTruthy();
    expect(node!.content).toMatchObject({ kind: "colorgrade", data: { sourceUrls: ["https://cdn/a.png"] } });
    expect(f.getWorkflow().edges.some((e) => e.source.nodeId === f.imgNodeId && e.target.nodeId === node!.id)).toBe(true);
  });

  test("view-create|panorama|cylindrical 写 projection", () => {
    const f = fixture();
    detach = attachImageViewNodeListeners(f.deps);
    f.dispatch("zhiying:view-node-create", { nodeId: f.imgNodeId, kind: "panorama", projection: "cylindrical" });
    const data = (f.findByKind("panorama")!.content as { data?: Record<string, unknown> }).data;
    expect(data?.projection).toBe("cylindrical");
    expect(data?.view).toEqual({ yaw: 0, pitch: 0, zoom: 1 });
  });

  test("view-node-patch 合并 data 不丢 sourceUrls", () => {
    const f = fixture();
    detach = attachImageViewNodeListeners(f.deps);
    f.dispatch("zhiying:view-node-create", { nodeId: f.imgNodeId, kind: "compare" });
    const node = f.findByKind("compare")!;
    f.dispatch("zhiying:view-node-patch", { nodeId: node.id, patch: { split: 0.7 } });
    const data = (f.find(node.id)!.content as { data?: Record<string, unknown> }).data;
    expect(data?.split).toBe(0.7);
    expect(data?.sourceUrls).toEqual(["https://cdn/a.png"]);
  });

  test("colorgrade-commit：blob 落 outputUrl + preview.assets + success（下游引用真实像素）", async () => {
    const f = fixture();
    detach = attachImageViewNodeListeners(f.deps);
    f.dispatch("zhiying:view-node-create", { nodeId: f.imgNodeId, kind: "colorgrade" });
    const node = f.findByKind("colorgrade")!;
    f.dispatch("zhiying:colorgrade-commit", { nodeId: node.id, params: { brightness: 20 }, blob: new Blob(["png"], { type: "image/png" }) });
    await vi.waitFor(() => {
      const next = f.find(node.id)!;
      expect((next.content as { data?: Record<string, unknown> }).data?.outputUrl).toBe("blob:mock-output");
    });
    const next = f.find(node.id)!;
    expect(next.status).toBe("success");
    expect(next.preview.assets).toEqual(["blob:mock-output"]);
  });

  test("panorama-capture：截图落派生 image 节点", async () => {
    const f = fixture();
    detach = attachImageViewNodeListeners(f.deps);
    f.dispatch("zhiying:view-node-create", { nodeId: f.imgNodeId, kind: "panorama" });
    const pano = f.findByKind("panorama")!;
    const before = f.getWorkflow().nodes.length;
    f.dispatch("zhiying:panorama-capture", { nodeId: pano.id, blob: new Blob(["shot"], { type: "image/png" }) });
    await vi.waitFor(() => expect(f.getWorkflow().nodes.length).toBe(before + 1));
    const shot = f.getWorkflow().nodes.find((n) => n.title.includes("截图"));
    expect(shot?.kind).toBe("image");
    expect(shot?.content).toMatchObject({ kind: "image", url: "blob:mock-output" });
  });

  test("image-transform|resize → 派生 image 节点；无图节点报错 banner", async () => {
    const f = fixture();
    detach = attachImageViewNodeListeners(f.deps);
    f.dispatch("zhiying:image-transform", { nodeId: f.imgNodeId, op: "resize", params: { scale: 0.5 } });
    await vi.waitFor(() => {
      const out = f.getWorkflow().nodes.find((n) => n.title.includes("尺寸"));
      expect(out?.content).toMatchObject({ kind: "image" });
    });
    // 边：源图 produces image → image 节点 accepts image，边成立
    const out = f.getWorkflow().nodes.find((n) => n.title.includes("尺寸"))!;
    expect(f.getWorkflow().edges.some((e) => e.source.nodeId === f.imgNodeId && e.target.nodeId === out.id)).toBe(true);

    const empty = addWorkflowNode(f.getWorkflow(), "image", { x: 0, y: 0 }, { title: "空图" });
    f.deps.setWorkflow(empty.workflow);
    detach(); detach = attachImageViewNodeListeners({ ...f.deps, workflow: f.getWorkflow() });
    f.dispatch("zhiying:image-transform", { nodeId: empty.nodeId, op: "crop", params: { rect: { x: 0, y: 0, w: 0.5, h: 0.5 } } });
    await vi.waitFor(() => expect(f.banners.some((m) => m.includes("没有可处理的图片"))).toBe(true));
  });

  test("image-transform|slice → 一图多产物", async () => {
    const f = fixture();
    detach = attachImageViewNodeListeners(f.deps);
    f.dispatch("zhiying:image-transform", { nodeId: f.imgNodeId, op: "slice", params: { cols: 2, rows: 2 } });
    await vi.waitFor(() => {
      const out = f.getWorkflow().nodes.find((n) => n.title.includes("宫格"));
      expect((out?.content as { urls?: unknown[] })?.urls).toHaveLength(4);
    });
  });

  test("refreshViewNodeOutputs：死链 blob outputUrl 被剥除回未输出态", () => {
    const f = fixture();
    const grade = addWorkflowNode(f.getWorkflow(), "colorgrade", { x: 300, y: 0 }, {
      title: "调色",
      status: "success",
      content: { kind: "colorgrade", data: { outputUrl: "blob:dead-link", params: { brightness: 10 } } },
      preview: { kind: "image", assets: ["blob:dead-link"] },
    });
    f.deps.setWorkflow(grade.workflow);
    detach = attachImageViewNodeListeners({ ...f.deps, workflow: f.getWorkflow() });
    const node = f.find(grade.nodeId!)!;
    expect((node.content as { data?: Record<string, unknown> }).data?.outputUrl).toBeUndefined();
    expect(node.preview.assets).toEqual([]);
  });
});
