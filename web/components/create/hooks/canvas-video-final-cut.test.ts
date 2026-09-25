import { describe, expect, test } from "vitest";
import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { buildFinalCutDraft } from "./canvas-video-final-cut";

function draftNodeWorkflow(withReference = false) {
  const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
  const nodeId = created.nodeId as WorkflowNodeId;
  let workflow = created.workflow;
  let upstreamId: WorkflowNodeId | null = null;
  if (withReference) {
    const upstream = addWorkflowNode(workflow, "image", { x: -500, y: 0 });
    upstreamId = upstream.nodeId as WorkflowNodeId;
    workflow = connectWorkflowNodes(upstream.workflow, upstreamId, nodeId, "reference").workflow;
  }
  return {
    nodeId,
    upstreamId,
    workflow: {
      ...workflow,
      nodes: workflow.nodes.map((node) => node.id === nodeId
        ? {
            ...node,
            status: "success" as const,
            content: {
              kind: "video" as const,
              videoUrl: "https://cdn.example/draft.mp4",
              prompt: "雨夜追车",
              model: "video-lite",
              generationType: "image-to-video" as const,
              draft: true,
              finalModelId: "video-hd",
              finalQuality: "1080p",
              settings: { ratio: "9:16", quality: "480p", durationSeconds: 6, generateAudio: true, count: 1 },
            },
          }
        : node),
    },
  };
}

describe("buildFinalCutDraft (G14 生成本编)", () => {
  test("inherits prompt, final model and full-quality settings from the draft node", () => {
    const { workflow, nodeId } = draftNodeWorkflow();
    const built = buildFinalCutDraft(nodeId, workflow);
    expect(built).not.toBeNull();
    const { draft, prompt } = built!;
    expect(prompt).toBe("雨夜追车");
    expect(draft.prompt).toBe("雨夜追车");
    expect(draft.modelId).toBe("video-hd");
    expect(draft.parameters.generationType).toBe("image-to-video");
    expect(draft.parameters.video).toEqual({ ratio: "9:16", quality: "1080p", durationSeconds: 6, generateAudio: true, count: 1 });
    // 正片不再是草稿。
    expect(draft.parameters.draft).toBeUndefined();
  });

  test("inherits the draft node's incoming reference edges as materials", () => {
    const { workflow, nodeId, upstreamId } = draftNodeWorkflow(true);
    const built = buildFinalCutDraft(nodeId, workflow)!;
    const ref = built.draft.references.find((reference) => reference.sourceNodeId === upstreamId);
    expect(ref?.sourceNodeKind).toBe("image");
    // 素材摘要随引用一并进 prompt 前缀（G9）。
    expect(built.draft.prompt).toContain("素材：图片「");
    expect(built.draft.prompt).toContain("雨夜追车");
  });

  test("non-draft nodes produce no final-cut draft", () => {
    const { workflow, nodeId } = draftNodeWorkflow();
    const undrafted = {
      ...workflow,
      nodes: workflow.nodes.map((node) => node.id === nodeId && node.content?.kind === "video"
        ? { ...node, content: { ...node.content, draft: false } }
        : node),
    };
    expect(buildFinalCutDraft(nodeId, undrafted)).toBeNull();
    expect(buildFinalCutDraft("node_missing" as WorkflowNodeId, workflow)).toBeNull();
  });
});
