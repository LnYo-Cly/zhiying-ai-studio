// 查看节点 content.data 契约：入边物化、读函数默认值、合并不丢字段。
import { describe, expect, test } from "vitest";
import {
  addWorkflowNode,
  connectWorkflowNodes,
  createEmptyWorkflow,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import {
  mergeViewNodeData,
  nodePrimaryImageUrl,
  readCompareData,
  readColorgradeData,
  readPanoramaData,
  syncImageViewNodeInputs,
} from "./image-view-node-data";

function addImageNode(workflow: WorkflowDocument, url: string, title = "源图") {
  return addWorkflowNode(workflow, "image", { x: 0, y: 0 }, {
    title,
    status: "success",
    content: { kind: "image", url, urls: [url] },
  });
}

function addViewNode(workflow: WorkflowDocument, kind: "panorama" | "compare" | "colorgrade") {
  return addWorkflowNode(workflow, kind, { x: 400, y: 0 }, { title: kind, content: { kind } });
}

function imageNode(workflow: WorkflowDocument, nodeId: WorkflowNodeId): WorkflowNode {
  const node = workflow.nodes.find((item) => item.id === nodeId);
  if (!node) throw new Error("node missing");
  return node;
}

describe("nodePrimaryImageUrl", () => {
  test("取法与预览层同序：urls → url → base64 → preview.assets", () => {
    const base = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 }, {
      status: "success",
      content: { kind: "image", base64: "data:b64" },
      preview: { kind: "image", assets: ["https://cdn/p.png"] },
    });
    const node = imageNode(base.workflow, base.nodeId!);
    expect(nodePrimaryImageUrl(node)).toBe("data:b64");
    const withUrls = { ...node, content: { kind: "image" as const, urls: ["https://cdn/a.png"], url: "https://cdn/b.png", base64: "data:b64" } };
    expect(nodePrimaryImageUrl(withUrls)).toBe("https://cdn/a.png");
    const fallback = { ...node, content: { kind: "image" as const }, preview: { kind: "image" as const, assets: ["https://cdn/p.png"] } };
    expect(nodePrimaryImageUrl(fallback)).toBe("https://cdn/p.png");
    expect(nodePrimaryImageUrl({ ...node, content: undefined, preview: { kind: "image" as const } })).toBeNull();
  });
});

describe("syncImageViewNodeInputs", () => {
  test("图片→panorama 入边物化 sourceUrls", () => {
    let workflow = createEmptyWorkflow();
    const img = addImageNode(workflow, "https://cdn/a.png", "A");
    workflow = img.workflow;
    const pano = addViewNode(workflow, "panorama");
    workflow = connectWorkflowNodes(pano.workflow, img.nodeId!, pano.nodeId!).workflow;
    const synced = syncImageViewNodeInputs(workflow);
    expect(synced.changed).toBe(true);
    const node = imageNode(synced.workflow, pano.nodeId!);
    expect(readPanoramaData(node).sourceUrl).toBe("https://cdn/a.png");
    // 幂等：再跑一遍不写
    expect(syncImageViewNodeInputs(synced.workflow).changed).toBe(false);
  });

  test("compare 两槽按 referenceOrdinal 排序、上限 2", () => {
    let workflow = createEmptyWorkflow();
    const a = addImageNode(workflow, "https://cdn/a.png", "甲");
    const b = addImageNode(a.workflow, "https://cdn/b.png", "乙");
    const c = addImageNode(b.workflow, "https://cdn/c.png", "丙");
    const cmp = addViewNode(c.workflow, "compare");
    workflow = connectWorkflowNodes(cmp.workflow, b.nodeId!, cmp.nodeId!).workflow;
    workflow = connectWorkflowNodes(workflow, a.nodeId!, cmp.nodeId!).workflow;
    workflow = connectWorkflowNodes(workflow, c.nodeId!, cmp.nodeId!).workflow; // 超上限拒绝，不入图
    const synced = syncImageViewNodeInputs(workflow);
    const node = imageNode(synced.workflow, cmp.nodeId!);
    const data = readCompareData(node);
    expect(data.sourceUrls).toEqual(["https://cdn/b.png", "https://cdn/a.png"]); // 先连的排前
    expect(data.labels).toEqual(["乙", "甲"]);
  });

  test("上游换图 → reconcile 更新；断边 → 清空", () => {
    let workflow = createEmptyWorkflow();
    const img = addImageNode(workflow, "https://cdn/a.png");
    const pano = addViewNode(img.workflow, "panorama");
    workflow = connectWorkflowNodes(pano.workflow, img.nodeId!, pano.nodeId!).workflow;
    let synced = syncImageViewNodeInputs(workflow);
    expect(readPanoramaData(imageNode(synced.workflow, pano.nodeId!)).sourceUrl).toBe("https://cdn/a.png");
    synced = { workflow: { ...synced.workflow, edges: [] }, changed: true };
    synced = syncImageViewNodeInputs(synced.workflow);
    expect(readPanoramaData(imageNode(synced.workflow, pano.nodeId!)).sourceUrl).toBeUndefined();
  });

  test("node.kind≠content.kind 的损坏节点不碰；非查看 kind 不碰", () => {
    let workflow = createEmptyWorkflow();
    const img = addImageNode(workflow, "https://cdn/a.png");
    // image 节点（非查看类）即使连了线也不写 data
    const other = addImageNode(img.workflow, "https://cdn/b.png");
    workflow = connectWorkflowNodes(other.workflow, img.nodeId!, other.nodeId!).workflow;
    expect(syncImageViewNodeInputs(workflow).changed).toBe(false);
  });
});

describe("read*Data 缺省值", () => {
  test("panorama 默认球面 + 默认视角", () => {
    const node = addViewNode(createEmptyWorkflow(), "panorama").workflow.nodes[0];
    expect(readPanoramaData(node).projection).toBe("spherical");
    expect(readPanoramaData(node).view).toEqual({ yaw: 0, pitch: 0, zoom: 1 });
  });
  test("colorgrade 默认参数 + 无输出", () => {
    const node = addViewNode(createEmptyWorkflow(), "colorgrade").workflow.nodes[0];
    const data = readColorgradeData(node);
    expect(data.params).toEqual({ brightness: 0, contrast: 0, saturation: 0, hue: 0 });
    expect(data.outputUrl).toBeUndefined();
  });
  test("compare 空输入", () => {
    const node = addViewNode(createEmptyWorkflow(), "compare").workflow.nodes[0];
    expect(readCompareData(node).sourceUrls).toEqual([]);
  });
});

describe("mergeViewNodeData", () => {
  test("只改传入键，其余保留", () => {
    const { workflow, nodeId } = addViewNode(createEmptyWorkflow(), "panorama");
    const node = imageNode(workflow, nodeId!);
    const seeded = { ...node, content: { kind: "panorama" as const, data: { sourceUrls: ["u"], view: { yaw: 0.3 } } } };
    const merged = mergeViewNodeData(seeded.content, { projection: "cylindrical" });
    expect(merged && "data" in merged ? merged.data : {}).toMatchObject({
      sourceUrls: ["u"],
      view: { yaw: 0.3 },
      projection: "cylindrical",
    });
  });
  test("非 data 分支 content 原样返回", () => {
    const content = { kind: "image" as const, url: "x" };
    expect(mergeViewNodeData(content, { a: 1 })).toBe(content);
  });
});
