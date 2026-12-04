import { describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerQuote, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { mergeComposerSettingsIntoContent } from "@/components/canvas/node-local-composer-types";
import { countPromotableDraftNodes, promoteSelectedDraftVideos, runSelectionGeneration } from "./run-selection-generation";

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

test("countPromotableDraftNodes 与 promoteSelectedDraftVideos 批量无损升级草稿视频为正片", async () => {
  vi.mocked(listComposerModels).mockReset().mockResolvedValue([
    { id: "seedance-pro", displayName: "Seedance Pro", providerId: "seedance", protocol: "provider_native", modality: "video", supportsVision: true, supportsTools: false, enabled: true },
  ]);
  vi.mocked(quoteComposer).mockReset().mockResolvedValue({
    quoteId: "quote_promote",
    estimatedCredits: 16,
    modality: "video",
  } as ComposerQuote);
  vi.mocked(submitComposer).mockReset().mockResolvedValue({
    submissionId: "sub_promote",
    status: "queued",
    modality: "video",
    reservedCredits: 16,
  } as ComposerSubmission);

  const first = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
  const second = addWorkflowNode(first.workflow, "video", { x: 300, y: 0 });
  const draftId = first.nodeId as WorkflowNodeId;
  const normalId = second.nodeId as WorkflowNodeId;
  const workflow: WorkflowDocument = {
    ...second.workflow,
    nodes: second.workflow.nodes.map((node) => node.id === draftId
      ? {
          ...node,
          status: "success" as const,
          content: {
            kind: "video" as const,
            prompt: "雨夜霓虹推镜",
            videoUrl: "https://cdn.example.com/draft.mp4",
            draft: true,
            finalModelId: "seedance-pro",
            finalQuality: "1080p" as const,
            settings: { ratio: "16:9", quality: "480p" as const, durationSeconds: 5, generateAudio: true, count: 1 },
          },
        }
      : {
          ...node,
          status: "success" as const,
          content: { kind: "video" as const, prompt: "正片无需升级", videoUrl: "https://cdn.example.com/final.mp4" },
        }),
  };

  expect(countPromotableDraftNodes(workflow, [draftId, normalId])).toBe(1);
  const apply = vi.fn();
  const setBanner = vi.fn();
  await promoteSelectedDraftVideos({ workflow, projectId: "project_1", setBanner, applyComposerSubmission: apply }, [draftId, normalId]);

  expect(quoteComposer).toHaveBeenCalledTimes(1);
  const promoted = vi.mocked(quoteComposer).mock.calls[0]?.[0] as ComposerDraft;
  expect(promoted.modelId).toBe("seedance-pro");
  expect(promoted.parameters.draft).toBe(false);
  expect(promoted.parameters.video).toMatchObject({ quality: "1080p", ratio: "16:9", durationSeconds: 5 });
  expect(apply).toHaveBeenCalledWith(draftId, expect.objectContaining({ submissionId: "sub_promote" }), "雨夜霓虹推镜", expect.objectContaining({ deriveToNewNode: true }));
  expect(setBanner).toHaveBeenCalledWith("已将 1 个草稿视频提交升级为正片（原草稿已保留）。");
});
