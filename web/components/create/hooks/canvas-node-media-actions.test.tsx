/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { patchNodeMedia, applyLocalMediaFileImpl } from "@/components/create/hooks/canvas-node-media-actions";

const { persistMock } = vi.hoisted(() => ({ persistMock: vi.fn() }));
vi.mock("@/lib/zhiying/canvas-media-persist", () => ({ persistCanvasMediaFile: persistMock }));

describe("patchNodeMedia", () => {
  test("writes image url into content and preview.assets", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const next = patchNodeMedia(node, "image", "https://cdn.example/a.png", { assetIds: ["ast_1"], fileName: "原图.png", status: "success" });
    expect(next.content?.kind).toBe("image");
    if (next.content?.kind === "image") {
      expect(next.content.url).toBe("https://cdn.example/a.png");
      expect(next.content.assetIds).toEqual(["ast_1"]);
    }
    expect(next.preview.assets).toEqual(["https://cdn.example/a.png"]);
    expect(next.preview.caption).toBe("原图.png");
    expect(next.status).toBe("success");
  });

  test("writes videoUrl for video nodes", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const next = patchNodeMedia(node, "video", "https://cdn.example/v.mp4");
    expect(next.content?.kind).toBe("video");
    if (next.content?.kind === "video") expect(next.content.videoUrl).toBe("https://cdn.example/v.mp4");
  });

  test("uses the first non-empty image asset as the node primary url", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const next = patchNodeMedia(node, "image", "", {
      imageAssets: [
        { url: "", status: "error", errorDetails: "生成失败" },
        { url: "https://cdn.example/second.png", status: "success" },
      ],
    });

    expect(next.content?.kind === "image" && next.content.url).toBe("https://cdn.example/second.png");
    expect(next.preview.assets).toEqual(["https://cdn.example/second.png"]);
  });

  test("keeps uploaded video filename in preview metadata", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const next = patchNodeMedia(node, "video", "blob:video", { fileName: "原片.mp4" });
    expect(next.preview.caption).toBe("原片.mp4");
  });
});

describe("画布媒体上传进度（真实可见状态行）", () => {
  let container: HTMLDivElement;
  let root: Root;
  const banners: string[] = [];

  beforeEach(() => {
    persistMock.mockReset();
    banners.length = 0;
    if (typeof URL.createObjectURL !== "function") {
      Object.defineProperty(URL, "createObjectURL", { configurable: true, value: () => "blob:stub" });
      Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => undefined });
    }
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  function renderStatus(text: string) {
    act(() => { root.render(<span role="status">{text}</span>); });
  }

  test("上传大视频时状态行显示单调增长的百分比，最终为 100%", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
    let current = created.workflow;
    const setBanner = (value: string) => { banners.push(value); };
    const deps = {
      workflow: current,
      setWorkflow: (next: typeof current) => { current = next as typeof current; },
      setSelectedNodeId: () => undefined,
      setSelectedEdgeId: () => undefined,
      setComposerNodeId: () => undefined,
      setBanner,
      pushCanvasSnapshot: () => undefined,
      getNode: (wf: typeof current, id: string) => wf.nodes.find((n) => n.id === id),
    };
    const file = new File(["video-bytes"], "原片.mp4", { type: "video/mp4" });
    persistMock.mockImplementation(async (_projectId, _file, _kind, onProgress) => {
      onProgress?.(0.25);
      onProgress?.(0.5);
      onProgress?.(1);
      return { url: "/api/backend/delivery/原片.mp4", assetId: "ast_1" };
    });

    await act(async () => {
      applyLocalMediaFileImpl(deps as never, created.nodeId!, file);
      await Promise.resolve();
    });
    await act(async () => { await Promise.resolve(); });
    // 状态行（canvas-toolbar.tsx:129 role="status"）渲染最后一次进度，验证用户真正看到的文本。
    const shown = banners.filter((b) => b.includes("%"));
    expect(shown).toEqual(["正在上传到存储… 原片.mp4 25%", "正在上传到存储… 原片.mp4 50%", "正在上传到存储… 原片.mp4 100%"]);
    renderStatus(shown.at(-1) ?? "");
    expect(container.querySelector('[role="status"]')?.textContent).toContain("100%");
    expect(persistMock.mock.calls[0][3]).toBeTypeOf("function");
  });
});
