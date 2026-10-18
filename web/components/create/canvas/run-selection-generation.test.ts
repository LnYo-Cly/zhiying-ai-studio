import { describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerQuote, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { mergeComposerSettingsIntoContent } from "@/components/canvas/node-local-composer-types";
import { runSelectionGeneration } from "./run-selection-generation";

vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  listComposerModels: vi.fn(),
  quoteComposer: vi.fn(),
  submitComposer: vi.fn(),
}));

function imageWorkflow() {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  const nodeId = created.nodeId as WorkflowNodeId;
  const workflow: WorkflowDocument = {
    ...created.workflow,
    nodes: created.workflow.nodes.map((node) => node.id === nodeId
      ? {
          ...node,
          status: "error",
          content: {
            kind: "image",
            prompt: "雨夜街头",
            model: "seedance-image",
            ratio: "9:16",
            resolution: "2k",
            count: 4,
            referenceStrength: 0.72,
          },
        }
      : node),
  };
  return { workflow, nodeId };
}

describe("runSelectionGeneration", () => {
  test("direct retry can rebuild a failed text submission from its persisted prompt", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "text", { x: 0, y: 0 });
    const nodeId = created.nodeId as WorkflowNodeId;
    const workflow = {
      ...created.workflow,
      nodes: created.workflow.nodes.map((node) => node.id === nodeId
        ? { ...node, status: "error" as const, content: { kind: "text" as const, body: "", prompt: "重试这段旁白" } }
        : node),
    };
    const applyComposerSubmission = vi.fn();
    vi.mocked(listComposerModels).mockReset().mockResolvedValue([{ id: "text-model", modality: "text", enabled: true } as never]);
    vi.mocked(quoteComposer).mockReset().mockResolvedValue({ quoteId: "quote_text" } as ComposerQuote);
    vi.mocked(submitComposer).mockReset().mockResolvedValue({
      submissionId: "sub_text",
      status: "queued",
      modality: "text",
      reservedCredits: 1,
    } as ComposerSubmission);

    await runSelectionGeneration({ workflow, projectId: "project_1", setBanner: vi.fn(), applyComposerSubmission }, [nodeId], { includeText: true });

    const draft = vi.mocked(quoteComposer).mock.calls[0]?.[0] as ComposerDraft;
    expect(draft.modality).toBe("text");
    expect(draft.prompt).toBe("重试这段旁白");
    expect(submitComposer).toHaveBeenCalledWith("quote_text", draft);
    expect(applyComposerSubmission).toHaveBeenCalledWith(nodeId, expect.objectContaining({ submissionId: "sub_text" }), "重试这段旁白", { imageIndex: undefined, draft: expect.anything() });
  });

  test("direct retry reuses persisted image generation parameters", async () => {
    const { workflow, nodeId } = imageWorkflow();
    const applyComposerSubmission = vi.fn();
    vi.mocked(listComposerModels).mockReset().mockResolvedValue([]);
    vi.mocked(quoteComposer).mockReset().mockResolvedValue({ quoteId: "quote_1" } as ComposerQuote);
    vi.mocked(submitComposer).mockReset().mockResolvedValue({
      submissionId: "sub_1",
      status: "queued",
      modality: "image",
      reservedCredits: 1,
    } as ComposerSubmission);

    await runSelectionGeneration({
      workflow,
      projectId: "project_1",
      setBanner: vi.fn(),
      applyComposerSubmission,
    }, [nodeId]);

    expect(listComposerModels).not.toHaveBeenCalled();
    const draft = vi.mocked(quoteComposer).mock.calls[0]?.[0] as ComposerDraft;
    expect(draft.modelId).toBe("seedance-image");
    expect(draft.parameters.image).toMatchObject({
      ratio: "9:16",
      resolution: "2k",
      count: 4,
      referenceStrength: 0.72,
    });
    expect(submitComposer).toHaveBeenCalledWith("quote_1", draft);
    expect(applyComposerSubmission).toHaveBeenCalledWith(nodeId, expect.objectContaining({ submissionId: "sub_1" }), "雨夜街头", { imageIndex: undefined, draft: expect.anything() });
  });

  test("marks only the retried image slot failed when submission throws", async () => {
    const { workflow, nodeId } = imageWorkflow();
    const applyComposerSubmission = vi.fn();
    vi.mocked(listComposerModels).mockReset();
    vi.mocked(quoteComposer).mockReset().mockResolvedValue({ quoteId: "quote_1" } as ComposerQuote);
    vi.mocked(submitComposer).mockReset().mockRejectedValue(new Error("余额不足"));

    await runSelectionGeneration({
      workflow,
      projectId: "project_1",
      setBanner: vi.fn(),
      applyComposerSubmission,
    }, [nodeId], { imageCount: 1, imageIndex: 2 });

    expect(applyComposerSubmission).toHaveBeenCalledWith(nodeId, expect.objectContaining({
      status: "failed",
      error: { code: "submission_submit_failed", message: "余额不足" },
    }), "雨夜街头", { imageIndex: 2, draft: expect.anything() });
  });
});

test("面板参数写回 content 后，打组运行按所选画幅请求（不再回落 16:9）", async () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  const nodeId = created.nodeId as WorkflowNodeId;
  // Composer 面板选 4:3/1K 后经 handleComposerSettingsCommit 落到节点 content。
  const content = mergeComposerSettingsIntoContent({ kind: "image" as const, prompt: "雨夜街头" }, "image", {
    imageSettings: { ratio: "4:3", resolution: "1k", count: 1 },
  });
  const workflow: WorkflowDocument = {
    ...created.workflow,
    nodes: created.workflow.nodes.map((node) => node.id === nodeId ? { ...node, status: "error" as const, content } : node),
  };
  vi.mocked(listComposerModels).mockReset().mockResolvedValue([]);
  vi.mocked(quoteComposer).mockReset().mockResolvedValue({ quoteId: "quote_43" } as ComposerQuote);
  vi.mocked(submitComposer).mockReset().mockResolvedValue({
    submissionId: "sub_43",
    status: "queued",
    modality: "image",
    reservedCredits: 1,
  } as ComposerSubmission);

  await runSelectionGeneration({ workflow, projectId: "project_1", setBanner: vi.fn(), applyComposerSubmission: vi.fn() }, [nodeId]);

  const draft = vi.mocked(quoteComposer).mock.calls[0]?.[0] as ComposerDraft;
  expect(draft.parameters.image).toMatchObject({ ratio: "4:3", resolution: "1k", count: 1 });
});
