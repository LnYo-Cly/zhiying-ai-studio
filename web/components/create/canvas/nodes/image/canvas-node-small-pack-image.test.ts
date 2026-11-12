/** @vitest-environment jsdom */
/**
 * Y11a K1/K2 行为验收（先红后绿）：
 *  - K1 旋转纯函数：宽高互换 + 像素位置（左/右转 90°）；
 *  - K1 事件：transform|rotate 生成新节点、一条从原节点出发的边、原节点数据不变；
 *  - K2 事件：edit-copy 生成空图片节点、一条从原节点出发的边、标题「·编辑副本」、
 *    原节点数据不变、不触发生成；新节点入边能被 composer 识别为图片引用。
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  addWorkflowNode,
  createEmptyWorkflow,
  type WorkflowDocument,
} from "@/lib/zhiying/workflow-model";
import { getIncomingComposerReferences } from "@/components/canvas/composer-reference-utils";
import { attachImageViewNodeListeners } from "./image-view-node-actions";
import { rotateDims, rotatePixel } from "./image-transform";

vi.mock("./image-transform-render", () => ({
  loadImage: vi.fn(async () => ({ naturalWidth: 400, naturalHeight: 200 })),
  renderCropBlob: vi.fn(async () => new Blob(["crop"], { type: "image/png" })),
  renderResizeBlob: vi.fn(async () => new Blob(["resize"], { type: "image/png" })),
  renderGridTileBlobs: vi.fn(async () => [new Blob(["g"], { type: "image/png" })]),
  renderAnnotateBlob: vi.fn(async () => new Blob(["ann"], { type: "image/png" })),
  renderColorgradeBlob: vi.fn(async () => new Blob(["grade"], { type: "image/png" })),
  renderPanoramaCaptureBlob: vi.fn(async () => new Blob(["pano"], { type: "image/png" })),
  renderRotateBlob: vi.fn(async () => new Blob(["rot"], { type: "image/png" })),
  blobToPngFile: vi.fn((blob: Blob, name: string) => new File([blob], name, { type: "image/png" })),
  canvasToBlob: vi.fn(),
}));

function fixture() {
  let workflow = { ...createEmptyWorkflow(), projectId: "local-canvas" };
  const img = addWorkflowNode(workflow, "image", { x: 0, y: 0 }, {
    title: "源图",
    status: "success",
    content: { kind: "image", url: "https://cdn/a.png", urls: ["https://cdn/a.png"], assetIds: ["ast_1"] },
  });
  workflow = img.workflow;
  const sourceBefore = JSON.stringify(workflow.nodes.find((n) => n.id === img.nodeId));
  const banners: string[] = [];
  const deps = {
    workflow,
    setBanner: (m: string) => banners.push(m),
    setWorkflow: (updater: unknown) => {
      workflow = typeof updater === "function" ? (updater as (w: WorkflowDocument) => WorkflowDocument)(workflow) : (updater as WorkflowDocument);
    },
  };
  const dispatch = (type: string, detail: unknown) => window.dispatchEvent(new CustomEvent(type, { detail }));
  return {
    deps, banners, dispatch, sourceBefore, imgNodeId: img.nodeId!,
    getWorkflow: () => workflow,
    source: () => workflow.nodes.find((n) => n.id === img.nodeId),
  };
}

describe("K1 旋转纯函数（宽高互换 + 像素位置）", () => {
  test("400×200 左/右转后都是 200×400", () => {
    expect(rotateDims(400, 200)).toEqual({ width: 200, height: 400 });
    expect(rotateDims(400, 200)).toEqual({ width: 200, height: 400 });
  });

  test("右转 90°：源 (0,0)→(199,0)，(399,0)→(199,199)，宽高互换", () => {
    // 源 400×200。右转后 200×400，源左上落到输出右上。
    expect(rotatePixel(0, 0, 400, 200, "right")).toEqual({ x: 199, y: 0 });
    expect(rotatePixel(399, 0, 400, 200, "right")).toEqual({ x: 199, y: 399 });
    expect(rotatePixel(0, 199, 400, 200, "right")).toEqual({ x: 0, y: 0 });
  });

  test("左转 90°：源 (0,0)→(0,399)，(399,0)→(0,0)，与右转互逆", () => {
    expect(rotatePixel(0, 0, 400, 200, "left")).toEqual({ x: 0, y: 399 });
    expect(rotatePixel(399, 0, 400, 200, "left")).toEqual({ x: 0, y: 0 });
    expect(rotatePixel(0, 199, 400, 200, "left")).toEqual({ x: 199, y: 399 });
    for (const [x, y] of [[0, 0], [7, 3], [399, 199]] as const) {
      const r = rotatePixel(x, y, 400, 200, "right");
      expect(rotatePixel(r.x, r.y, 200, 400, "left")).toEqual({ x, y });
    }
  });
});

describe("K1/K2 事件：派生新节点 + 一条源边 + 原节点不变", () => {
  let detach: (() => void) | undefined;
  beforeEach(() => {
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = () => "blob:mock-output";
  });
  afterEach(() => { detach?.(); detach = undefined; });

  test("K1 zhiying:image-transform|rotate 生成旋转结果节点、源边、原节点数据不变", async () => {
    const f = fixture();
    detach = attachImageViewNodeListeners(f.deps);
    f.dispatch("zhiying:image-transform", { nodeId: f.imgNodeId, op: "rotate", params: { direction: "right" } });
    await vi.waitFor(() => {
      expect(f.getWorkflow().nodes.find((n) => n.title.includes("右转"))).toBeTruthy();
    });
    const out = f.getWorkflow().nodes.find((n) => n.title.includes("右转"))!;
    expect(out.kind).toBe("image");
    expect(out.content).toMatchObject({ kind: "image", url: "blob:mock-output" });
    const fromSource = f.getWorkflow().edges.filter((e) => e.source.nodeId === f.imgNodeId && e.target.nodeId === out.id);
    expect(fromSource).toHaveLength(1);
    expect(fromSource[0]!.kind).toBe("reference");
    expect(JSON.stringify(f.source())).toBe(f.sourceBefore);
  });

  test("K1 左转同样生成结果节点且标题带「左转」", async () => {
    const f = fixture();
    detach = attachImageViewNodeListeners(f.deps);
    f.dispatch("zhiying:image-transform", { nodeId: f.imgNodeId, op: "rotate", params: { direction: "left" } });
    await vi.waitFor(() => expect(f.getWorkflow().nodes.find((n) => n.title.includes("左转"))).toBeTruthy());
  });

  test("K2 zhiying:image-edit-copy 生成空图片节点、源边、标题·编辑副本、原节点不变", () => {
    const f = fixture();
    detach = attachImageViewNodeListeners(f.deps);
    f.dispatch("zhiying:image-edit-copy", { nodeId: f.imgNodeId });
    const copy = f.getWorkflow().nodes.find((n) => n.title === "源图·编辑副本");
    expect(copy).toBeTruthy();
    expect(copy!.kind).toBe("image");
    // 「空的图片节点」：没有内联图片内容，原图只经入边作为参考输入。
    expect(copy!.content?.kind === "image" ? (copy!.content.url ?? "") : "").toBe("");
    expect(copy!.preview.assets ?? []).toEqual([]);
    expect(copy!.status).not.toBe("generating");
    const fromSource = f.getWorkflow().edges.filter((e) => e.source.nodeId === f.imgNodeId && e.target.nodeId === copy!.id);
    expect(fromSource).toHaveLength(1);
    expect(JSON.stringify(f.source())).toBe(f.sourceBefore);

    // 既有连线→引用派生规则：新节点的入边必须能被 composer 识别为图片引用。
    const nodes = new Map(f.getWorkflow().nodes.map((n) => [n.id, n]));
    const refs = getIncomingComposerReferences(copy!, f.getWorkflow().edges, nodes);
    expect(refs.length).toBe(1);
    expect(refs[0]!.sourceNodeId).toBe(f.imgNodeId);
    expect(refs[0]!.resourceKind).toBe("image");
    expect(refs[0]!.slot).toBe("reference");
  });

  test("K2 工具条动作串 → zhiying:image-edit-copy 事件", async () => {
    const { dispatchMediaToolbarAction } = await import("../../node-media-toolbar-actions");
    const seen: CustomEvent[] = [];
    const listener = (e: Event) => seen.push(e as CustomEvent);
    window.addEventListener("zhiying:image-edit-copy", listener);
    const f = fixture();
    dispatchMediaToolbarAction(f.source()!, "edit-copy", { onInpaint: () => undefined, onExpand: () => true });
    window.removeEventListener("zhiying:image-edit-copy", listener);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.detail).toEqual({ nodeId: f.imgNodeId });
  });

  test("K1 工具条动作串 → zhiying:image-transform rotate 参数", async () => {
    const { dispatchMediaToolbarAction } = await import("../../node-media-toolbar-actions");
    const seen: CustomEvent[] = [];
    const listener = (e: Event) => seen.push(e as CustomEvent);
    window.addEventListener("zhiying:image-transform", listener);
    const f = fixture();
    dispatchMediaToolbarAction(f.source()!, 'transform|rotate|{"direction":"left"}', { onInpaint: () => undefined, onExpand: () => true });
    window.removeEventListener("zhiying:image-transform", listener);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.detail).toEqual({ nodeId: f.imgNodeId, op: "rotate", params: { direction: "left" } });
  });
});
