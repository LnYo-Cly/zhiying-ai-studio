import { describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, getImageContentAssets, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { applyComposerSubmissionImpl } from "./canvas-composer-submission";

vi.mock("@/lib/zhiying/canvas-media-persist", () => ({
  resolveAssetDeliveryUrls: vi.fn(async (_projectId: string, assetIds: string[]) => assetIds.map((id) => `https://cdn.example/${id}.png`)),
}));

function imageWorkflow(content: Extract<WorkflowDocument["nodes"][number]["content"], { kind: "image" }>, status: WorkflowDocument["nodes"][number]["status"] = "success") {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  const nodeId = created.nodeId as WorkflowNodeId;
  return {
    workflow: {
      ...created.workflow,
      nodes: created.workflow.nodes.map((node) => node.id === nodeId ? { ...node, status, content } : node),
    },
    nodeId,
  };
}

function submission(status: ComposerSubmission["status"], patch: Partial<ComposerSubmission> = {}): ComposerSubmission {
  return { submissionId: "sub_1", status, modality: "image", reservedCredits: 1, ...patch };
}

function apply(workflow: WorkflowDocument, nodeId: WorkflowNodeId, next: ComposerSubmission, options?: Parameters<typeof applyComposerSubmissionImpl>[4]) {
  let current = workflow;
  const setWorkflow = (update: WorkflowDocument | ((value: WorkflowDocument) => WorkflowDocument)) => {
    current = typeof update === "function" ? update(current) : update;
  };
  applyComposerSubmissionImpl({
    workflow,
    setWorkflow,
    setComposerNodeId: () => undefined,
    setBanner: () => undefined,
  }, nodeId, next, "雨夜街头", options);
  return current.nodes.find((node) => node.id === nodeId)!;
}

describe("applyComposerSubmissionImpl", () => {
  test("canceled returns to default, preserves content, and clears error details", () => {
    const initial = imageWorkflow({ kind: "image", url: "https://cdn.example/old.png", urls: ["https://cdn.example/old.png"], prompt: "旧提示词" }, "error");
    const node = {
      ...initial.workflow.nodes.find((item) => item.id === initial.nodeId)!,
      errorDetails: "额度不足",
    };
    const workflow = { ...initial.workflow, nodes: initial.workflow.nodes.map((item) => item.id === initial.nodeId ? node : item) };
    const next = apply(workflow, initial.nodeId, submission("cancelled"));
    expect(next.status).toBe("default");
    expect(next.content).toEqual(node.content);
    expect(next.errorDetails).toBeUndefined();
  });

  test("failed submission propagates its reason and uses the fallback when absent", () => {
    const initial = imageWorkflow({ kind: "image", prompt: "雨夜", urls: ["https://cdn.example/old.png"] });
    const failed = apply(initial.workflow, initial.nodeId, submission("failed", { error: { code: "quota", message: "额度不足" } }));
    expect(failed.status).toBe("error");
    expect(failed.errorDetails).toBe("额度不足");
    expect(failed.content?.kind === "image" && failed.content.urls?.[0]).toMatchObject({ status: "error", errorDetails: "额度不足" });

    const fallback = apply(initial.workflow, initial.nodeId, submission("failed"));
    expect(fallback.errorDetails).toBe("生成失败");
  });

  test("failed text submission preserves the upstream reason for the error overlay", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "text", { x: 0, y: 0 });
    const nodeId = created.nodeId as WorkflowNodeId;
    const failed = apply(created.workflow, nodeId, {
      submissionId: "sub_text",
      status: "failed",
      modality: "text",
      reservedCredits: 0,
      error: { code: "upstream", message: "内容审核拒绝" },
    }, undefined);

    expect(failed.status).toBe("error");
    expect(failed.errorDetails).toBe("内容审核拒绝");
    expect(failed.content?.kind === "text" && failed.content.prompt).toBe("雨夜街头");
  });

  test("partial image retry changes only the requested slot and preserves settings", () => {
    const initial = imageWorkflow({
      kind: "image",
      prompt: "雨夜",
      model: "seedance-image",
      ratio: "9:16",
      resolution: "2k",
      count: 2,
      urls: [
        { url: "https://cdn.example/one.png", status: "success" },
        { url: "", status: "error", errorDetails: "内容审核拒绝" },
      ],
      assetIds: ["asset_one", "asset_two"],
    });
    const draft: Omit<ComposerDraft, "clientRequestId"> = {
      schemaVersion: "1",
      projectId: "local-canvas",
      nodeId: initial.nodeId,
      nodeKind: "image",
      modality: "image",
      operation: "generate",
      prompt: "雨夜",
      references: [],
      modelId: "seedance-image",
      parameters: { image: { ratio: "9:16", resolution: "2k", count: 2 } },
    };
    const retry = apply(initial.workflow, initial.nodeId, submission("running"), { imageIndex: 1, draft });
    expect(retry.status).toBe("generating");
    expect(retry.content).toMatchObject({ model: "seedance-image", ratio: "9:16", resolution: "2k", count: 2 });
    expect(retry.content?.kind === "image" && retry.content.urls).toEqual([
      { url: "https://cdn.example/one.png", status: "success" },
      { url: "", status: "loading" },
    ]);
  });

  test("all image slots fail for a whole-submission failure", () => {
    const initial = imageWorkflow({
      kind: "image",
      urls: [
        { url: "https://cdn.example/one.png", status: "success" },
        { url: "https://cdn.example/two.png", status: "success" },
      ],
      count: 2,
    });
    const failed = apply(initial.workflow, initial.nodeId, submission("failed", { error: { code: "upstream", message: "上游拒绝" } }));
    expect(failed.status).toBe("error");
    expect(failed.content?.kind === "image" && getImageContentAssets(failed.content.urls).every((asset) => asset.status === "error")).toBe(true);
  });
});
