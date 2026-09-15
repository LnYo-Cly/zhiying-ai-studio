import { describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type NodeContent, type WorkflowNode, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { deriveStoryboardColumns } from "./storyboard-data";

function makeNode(kind: WorkflowNodeKind, title: string, content?: NodeContent, previewAssets: string[] = []): WorkflowNode {
  const result = addWorkflowNode(createEmptyWorkflow(), kind as Exclude<WorkflowNodeKind, "start" | "end">, { x: 0, y: 0 }, { title, content });
  const node = result.workflow.nodes.find((item) => item.id === result.nodeId);
  if (!node) throw new Error("fixture node was not created");
  return { ...node, preview: { ...node.preview, assets: previewAssets } };
}

describe("deriveStoryboardColumns", () => {
  test("filters tool and hidden nodes, then applies the fixed media order", () => {
    const workflow = {
      nodes: [
        makeNode("video", "视频节点"),
        makeNode("director", "导演台"),
        makeNode("image", "图片节点"),
        makeNode("audio", "音频节点"),
        makeNode("smart-clip", "智能剪辑"),
        { ...makeNode("text", "隐藏文本"), visible: false },
        makeNode("text", "文本节点"),
      ],
    };

    expect(deriveStoryboardColumns(workflow).map((column) => column.kind)).toEqual(["audio", "text", "image", "video"]);
    expect(deriveStoryboardColumns(workflow).flatMap((column) => column.items.map((item) => item.nodeTitle))).toEqual([
      "音频节点", "文本节点", "图片节点", "视频节点",
    ]);
  });

  test("expands image sources in order and keeps asset ids aligned", () => {
    const node = makeNode("image", "图片节点", {
      kind: "image",
      urls: ["https://cdn.test/one.png", "https://cdn.test/two.png"],
      assetIds: ["asset_one", "asset_two"],
      model: "Lib Image",
      width: 1344,
      height: 2016,
    });
    const [column] = deriveStoryboardColumns({ nodes: [node] });

    expect(column.items.map((item) => item.title)).toEqual(["图片节点 - 副本1", "图片节点 - 副本2"]);
    expect(column.items.map((item) => item.assetId)).toEqual(["asset_one", "asset_two"]);
    expect(column.items[0].metadata).toEqual(["Lib Image", "1344×2016"]);
  });

  test("expands video preview assets and prints only available metadata", () => {
    const node = makeNode("video", "视频节点", {
      kind: "video",
      settings: { durationSeconds: 8 },
      width: 720,
      height: 1280,
      assetIds: ["asset_video_1", "asset_video_2"],
    }, ["https://cdn.test/one.mp4", "https://cdn.test/two.mp4"]);
    node.config = { ...node.config, modelId: "2.5" };
    const [column] = deriveStoryboardColumns({ nodes: [node] });

    expect(column.items).toHaveLength(2);
    expect(column.items[0].metadata).toEqual(["2.5", "8秒", "720×1280"]);
    expect(column.items[1].assetId).toBe("asset_video_2");
  });

  test("keeps one placeholder item for an empty media node and one text item per node", () => {
    const nodes = [
      makeNode("image", "待生成图片"),
      makeNode("audio", "待生成音频"),
      makeNode("text", "分镜文本", { kind: "text", body: "雨夜里，主角回头。" }),
    ];
    const columns = deriveStoryboardColumns({ nodes });

    expect(columns[0].items[0]).toMatchObject({ placeholder: true, title: "待生成音频 - 副本1" });
    expect(columns[1].items[0]).toMatchObject({ placeholder: false, text: "雨夜里，主角回头。" });
    expect(columns[2].items[0]).toMatchObject({ placeholder: true, url: undefined });
  });
});
