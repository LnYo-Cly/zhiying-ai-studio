import { describe, expect, it } from "vitest";
import { collectNodeMedia } from "./node-media-export";
import type { WorkflowNode } from "./workflow-model";

function base(partial: Partial<WorkflowNode> & Pick<WorkflowNode, "id" | "kind" | "content">): WorkflowNode {
  return {
    title: partial.title ?? "节点",
    subtitle: "",
    summary: "",
    detail: "",
    tags: [],
    metrics: [],
    actions: [],
    preview: partial.preview ?? { kind: "image" },
    box: { x: 0, y: 0, width: 100, height: 100 },
    status: "success",
    config: {},
    ...partial,
  };
}

describe("collectNodeMedia", () => {
  it("collects image urls and video/audio", () => {
    const image = base({
      id: "node_img",
      kind: "image",
      title: "海报",
      content: { kind: "image", url: "https://cdn.example/a.png", urls: ["https://cdn.example/b.png"] },
    });
    const video = base({
      id: "node_vid",
      kind: "video",
      title: "镜头",
      content: { kind: "video", videoUrl: "https://cdn.example/c.mp4" },
    });
    const empty = base({ id: "node_empty", kind: "image", content: { kind: "image" } });
    expect(collectNodeMedia(image).map((item) => item.url)).toEqual([
      "https://cdn.example/b.png",
      "https://cdn.example/a.png",
    ]);
    expect(collectNodeMedia(video)[0]?.assetType).toBe("video");
    expect(collectNodeMedia(empty)).toEqual([]);
  });

  it("collects object-form image assets while preserving their order", () => {
    const image = base({
      id: "node_assets",
      kind: "image",
      content: {
        kind: "image",
        url: "https://cdn.example/primary.png",
        urls: [
          { url: "https://cdn.example/loading.png", status: "loading" },
          { url: "https://cdn.example/ready.png", status: "success" },
        ],
      },
    });
    expect(collectNodeMedia(image).map((item) => item.url)).toEqual([
      "https://cdn.example/loading.png",
      "https://cdn.example/ready.png",
      "https://cdn.example/primary.png",
    ]);
  });
});
