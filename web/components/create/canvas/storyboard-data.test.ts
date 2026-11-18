import { describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type NodeContent, type NodeGroup, type WorkflowNode, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { applyShotClaimPatch } from "@/lib/zhiying/shot-claim";
import { deriveStoryboardColumns, orderStoryboardNodes } from "./storyboard-data";

function makeNode(kind: WorkflowNodeKind, title: string, content?: NodeContent, previewAssets: string[] = []): WorkflowNode {
  const result = addWorkflowNode(createEmptyWorkflow(), kind as WorkflowNodeKind, { x: 0, y: 0 }, { title, content });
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

describe("deriveStoryboardColumns 认领与锁定注入", () => {
  test("把 config.shotClaim 与 locked 注入每个故事板条目", () => {
    const node = makeNode("image", "已认领图片");
    // 用真实写回 API 造认领，避免测试自己编造 config JSON 形状。
    const claimed = applyShotClaimPatch({ ...createEmptyWorkflow(), nodes: [node] }, node.id, { assigneeId: "u1", assigneeName: "小林", status: "review" });
    const [column] = deriveStoryboardColumns({ nodes: [{ ...claimed.nodes[0], locked: true }] });

    expect(column.items[0].shotClaim).toMatchObject({ assigneeId: "u1", assigneeName: "小林", status: "review" });
    expect(column.items[0].shotClaim?.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(column.items[0].locked).toBe(true);
  });

  test("未认领节点注入 null 认领与 false 锁定", () => {
    const [column] = deriveStoryboardColumns({ nodes: [makeNode("video", "视频节点")] });

    expect(column.items[0].shotClaim).toBeNull();
    expect(column.items[0].locked).toBe(false);
  });
});

const imageNodes = (titles: string[]) => titles.map((title) => makeNode("image", title));

const storyboardGroup = (id: string, nodeIds: WorkflowNode["id"][], order?: WorkflowNode["id"][], kind: NodeGroup["kind"] = "storyboard"): NodeGroup =>
  ({ id, title: id, nodeIds, collapsed: false, kind, order });

const flattenedNodeIds = (columns: ReturnType<typeof deriveStoryboardColumns>) => columns.flatMap((column) => column.items.map((item) => item.nodeId));

describe("deriveStoryboardColumns 分镜组顺序", () => {
  test("没有分镜组时保持节点原有顺序", () => {
    const nodes = imageNodes(["A", "B", "C"]);
    expect(flattenedNodeIds(deriveStoryboardColumns({ nodes }))).toEqual(nodes.map((node) => node.id));
  });

  test("单个分镜组按 order 排在未分组节点之前，并给成员标镜头序号", () => {
    const [a, b, c, d] = imageNodes(["A", "B", "C", "D"]);
    const columns = deriveStoryboardColumns({ nodes: [a, b, c, d], groups: [storyboardGroup("g1", [a.id, c.id], [c.id, a.id])] });
    const items = columns.flatMap((column) => column.items);

    expect(items.map((item) => item.nodeId)).toEqual([c.id, a.id, b.id, d.id]);
    expect(items.map((item) => item.shotNumber)).toEqual([1, 2, undefined, undefined]);
  });

  test("多个分镜组按组的先后排列", () => {
    const [a, b, c, d] = imageNodes(["A", "B", "C", "D"]);
    const groups = [
      storyboardGroup("g1", [a.id, c.id], [c.id, a.id]),
      storyboardGroup("g2", [b.id, d.id], [d.id, b.id]),
    ];
    expect(flattenedNodeIds(deriveStoryboardColumns({ nodes: [a, b, c, d], groups }))).toEqual([c.id, a.id, d.id, b.id]);
  });

  test("order 残留已删除 id 或缺少成员时以 nodeIds 为准", () => {
    const [a, b, c, d] = imageNodes(["A", "B", "C", "D"]);
    const withStale = storyboardGroup("g1", [a.id, c.id], [c.id, "node_deleted" as WorkflowNode["id"], a.id]);
    expect(flattenedNodeIds(deriveStoryboardColumns({ nodes: [a, b, c, d], groups: [withStale] }))).toEqual([c.id, a.id, b.id, d.id]);

    const missingMember = storyboardGroup("g2", [a.id, b.id, c.id], [c.id]);
    expect(flattenedNodeIds(deriveStoryboardColumns({ nodes: [a, b, c, d], groups: [missingMember] }))).toEqual([c.id, a.id, b.id, d.id]);
  });

  test("非分镜组不参与排序", () => {
    const [a, b] = imageNodes(["A", "B"]);
    const groups = [storyboardGroup("g1", [a.id, b.id], [b.id, a.id], "reference")];
    expect(flattenedNodeIds(deriveStoryboardColumns({ nodes: [a, b], groups }))).toEqual([a.id, b.id]);
  });

  test("orderStoryboardNodes 是排序的唯一纯函数入口", () => {
    const [a, b, c, d] = imageNodes(["A", "B", "C", "D"]);
    expect(orderStoryboardNodes([a, b, c, d]).map((node) => node.id)).toEqual([a.id, b.id, c.id, d.id]);

    const groups = [
      storyboardGroup("g1", [a.id, c.id], [c.id, "node_deleted" as WorkflowNode["id"]]),
      storyboardGroup("g2", [b.id, d.id], [d.id, b.id]),
    ];
    expect(orderStoryboardNodes([a, b, c, d], groups).map((node) => node.id)).toEqual([c.id, a.id, d.id, b.id]);
    expect(orderStoryboardNodes([a, b, c, d], [storyboardGroup("g1", [a.id, b.id], [b.id])]).map((node) => node.id))
      .toEqual([b.id, a.id, c.id, d.id]);
  });

  test("导出/下载消费的扁平化结果沿用同一顺序", () => {
    const [a, b, c] = imageNodes(["A", "B", "C"]);
    const workflow = { ...createEmptyWorkflow(), nodes: [a, b, c], groups: [storyboardGroup("g1", [a.id, b.id], [b.id, a.id])] };
    const exported = deriveStoryboardColumns(workflow).flatMap((column) => column.items.map((item) => ({ id: item.id, nodeId: item.nodeId })));

    expect(exported.map((item) => item.nodeId)).toEqual([b.id, a.id, c.id]);
  });
});
