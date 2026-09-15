import { describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { patchNodeMedia } from "@/components/create/hooks/canvas-node-media-actions";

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
