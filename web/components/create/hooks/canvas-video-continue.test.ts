import { describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { buildContinueDraft, DEFAULT_CONTINUE_PROMPT } from "./canvas-video-continue";

function sourceVideoWorkflow() {
  const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
  const nodeId = created.nodeId as WorkflowNodeId;
  return {
    source: {
      ...created.workflow.nodes.find((node) => node.id === nodeId)!,
      status: "success" as const,
      content: {
        kind: "video" as const,
        videoUrl: "https://cdn.example/a.mp4",
        prompt: "街头追逐",
        model: "video-pro",
        settings: { ratio: "16:9", quality: "720p", durationSeconds: 6, generateAudio: true, count: 1 },
      },
    },
    workflow: created.workflow,
  };
}

describe("buildContinueDraft（LibTV1.5 智能续写·prompt 级）", () => {
  test("尾帧资产作 first-frame 参考槽，生成类型锁 first-frame，沿用源视频设置", () => {
    const { workflow, source } = sourceVideoWorkflow();
    const draft = buildContinueDraft({
      workflow,
      source,
      videoNodeId: "node_next" as WorkflowNodeId,
      frameNodeId: "node_frame" as WorkflowNodeId,
      frameAssetId: "ast_tail",
      prompt: "镜头推进到雨夜街口",
      modelId: "video-pro",
    });
    expect(draft.modality).toBe("video");
    expect(draft.operation).toBe("generate");
    expect(draft.parameters.generationType).toBe("first-frame");
    expect(draft.parameters.video).toEqual({ ratio: "16:9", quality: "720p", durationSeconds: 6, generateAudio: true, count: 1 });
    expect(draft.references).toEqual([
      expect.objectContaining({ sourceNodeId: "node_frame", sourceNodeKind: "image", slot: "first-frame", assetId: "ast_tail", ordinal: 1 }),
    ]);
  });

  test("缺省参数回落安全默认", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
    const source = { ...created.workflow.nodes[0]!, content: { kind: "video" as const, videoUrl: "https://cdn.example/a.mp4" } };
    const draft = buildContinueDraft({
      workflow: created.workflow,
      source,
      videoNodeId: "node_next" as WorkflowNodeId,
      frameNodeId: "node_frame" as WorkflowNodeId,
      prompt: DEFAULT_CONTINUE_PROMPT,
    });
    expect(draft.parameters.video).toMatchObject({ ratio: "16:9", quality: "720p", durationSeconds: 5 });
    expect(draft.references[0]?.assetId).toBeUndefined();
  });
});
