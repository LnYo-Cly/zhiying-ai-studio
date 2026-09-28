import { describe, expect, test } from "vitest";
import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { buildNodeReshootDraft } from "./canvas-node-reshoot";

function mediaWorkflow(kind: "image" | "video", content: Record<string, unknown>, withImageRef = false) {
  const created = addWorkflowNode(createEmptyWorkflow(), kind, { x: 0, y: 0 });
  const nodeId = created.nodeId as WorkflowNodeId;
  let workflow = created.workflow;
  if (withImageRef) {
    const upstream = addWorkflowNode(workflow, "image", { x: -500, y: 0 });
    const upstreamId = upstream.nodeId as WorkflowNodeId;
    workflow = {
      ...connectWorkflowNodes(upstream.workflow, upstreamId, nodeId, "reference").workflow,
      nodes: upstream.workflow.nodes.map((node) => node.id === upstreamId
        ? { ...node, content: { kind: "image" as const, url: "https://cdn.example/ref.png", assetIds: ["ast_ref"] } }
        : node),
    };
  }
  return {
    nodeId,
    workflow: {
      ...workflow,
      nodes: workflow.nodes.map((node) => node.id === nodeId
        ? { ...node, status: "success" as const, content: { kind, ...content } }
        : node),
    },
  };
}

describe("buildNodeReshootDraft（LibTV1.5 重拍/重渲）", () => {
  test("视频节点沿用 prompt/model/generationType/settings + 入边引用与素材摘要", () => {
    const { workflow, nodeId } = mediaWorkflow("video", {
      prompt: "雨夜追车",
      model: "video-hd",
      generationType: "first-last-frame",
      settings: { ratio: "9:16", quality: "1080p", durationSeconds: 8, generateAudio: false, count: 1 },
      references: [],
    }, true);
    const node = workflow.nodes.find((item) => item.id === nodeId)!;
    const built = buildNodeReshootDraft(workflow, node)!;
    expect(built.prompt).toBe("雨夜追车");
    expect(built.draft.operation).toBe("generate");
    expect(built.draft.modality).toBe("video");
    expect(built.draft.modelId).toBe("video-hd");
    expect(built.draft.parameters.generationType).toBe("first-last-frame");
    expect(built.draft.parameters.video).toEqual({ ratio: "9:16", quality: "1080p", durationSeconds: 8, generateAudio: false, count: 1 });
    expect(built.draft.references).toHaveLength(1);
    expect(built.draft.prompt).toContain("素材：图片「");
    expect(built.draft.prompt).toContain("雨夜追车");
  });

  test("图片节点沿用 ratio/resolution/count 并解析编辑源图资产", () => {
    const { workflow, nodeId } = mediaWorkflow("image", {
      prompt: "赛博猫",
      model: "img-pro",
      ratio: "1:1",
      resolution: "2k",
      count: 4,
    }, true);
    const node = workflow.nodes.find((item) => item.id === nodeId)!;
    const built = buildNodeReshootDraft(workflow, node)!;
    expect(built.draft.modality).toBe("image");
    expect(built.draft.modelId).toBe("img-pro");
    expect(built.draft.parameters.image).toMatchObject({ ratio: "1:1", resolution: "2k", count: 4, sourceAssetIds: ["ast_ref"] });
  });

  test("素材职责 note 随素材摘要进 prompt（LibTV1.5）", () => {
    const { workflow, nodeId } = mediaWorkflow("video", { prompt: "续镜" }, true);
    const upstreamId = workflow.edges.find((edge) => edge.target.nodeId === nodeId)!.source.nodeId;
    const withNote = {
      ...workflow,
      nodes: workflow.nodes.map((node) => node.id === nodeId
        ? { ...node, content: { ...(node.content as object), kind: "video" as const, references: [{ role: "reference" as const, nodeId: upstreamId, note: "定义身材比例与服饰结构" }] } }
        : node),
    };
    const node = withNote.nodes.find((item) => item.id === nodeId)!;
    const built = buildNodeReshootDraft(withNote, node)!;
    expect(built.draft.prompt).toContain("（定义身材比例与服饰结构）");
  });

  test("无 prompt 且无入边引用 → 不可重拍", () => {
    const { workflow, nodeId } = mediaWorkflow("video", { videoUrl: "https://cdn.example/v.mp4" });
    const node = workflow.nodes.find((item) => item.id === nodeId)!;
    expect(buildNodeReshootDraft(workflow, node)).toBeNull();
  });
});
