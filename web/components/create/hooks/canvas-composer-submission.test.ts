import { describe, expect, test, vi } from "vitest";
import { addWorkflowNode, connectWorkflowNodes, createEmptyWorkflow, getImageContentAssets, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { applyComposerSubmissionImpl } from "./canvas-composer-submission";

const layoutState = vi.hoisted(() => ({ value: "spread" as "spread" | "pile" }));
vi.mock("./use-canvas-appearance", () => ({
  getCanvasAppearance: () => ({ theme: "dark", grid: "dot", resultLayout: layoutState.value }),
}));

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

describe("applyComposerSubmissionImpl derivation (D2)", () => {
  const visible = (workflow: WorkflowDocument) => workflow.nodes.filter((node) => node.kind !== "start" && node.kind !== "end");
  function run(workflow: WorkflowDocument, nodeId: WorkflowNodeId, next: ComposerSubmission, options?: Parameters<typeof applyComposerSubmissionImpl>[4]) {
    let current = workflow;
    const setWorkflow = (update: WorkflowDocument | ((value: WorkflowDocument) => WorkflowDocument)) => {
      current = typeof update === "function" ? update(current) : update;
    };
    applyComposerSubmissionImpl({ workflow, setWorkflow, setComposerNodeId: () => undefined, setBanner: () => undefined }, nodeId, next, "雨夜街头", options);
    return current;
  }

  test("content node + new submission → derives result node right with result edge and metadata", () => {
    const initial = imageWorkflow({
      kind: "image",
      prompt: "旧图",
      submissionId: "sub_old",
      url: "https://cdn.example/old.png",
      urls: [{ url: "https://cdn.example/old.png", status: "success" }],
      assetIds: ["asset_old"],
    });
    const next = run(initial.workflow, initial.nodeId, submission("queued", { submissionId: "sub_new" }));

    const source = next.nodes.find((node) => node.id === initial.nodeId)!;
    expect(source.content?.kind === "image" && source.content.assetIds).toEqual(["asset_old"]);
    expect(source.status).toBe("success");

    const derived = visible(next).find((node) => node.id !== initial.nodeId)!;
    expect(derived.kind).toBe("image");
    expect(derived.status).toBe("generating");
    expect(derived.box.x).toBeGreaterThan(source.box.x + source.box.width);
    expect(derived.config?.derivedFrom).toBe(initial.nodeId);
    expect(derived.content?.kind === "image" && derived.content.submissionId).toBe("sub_new");
    expect(derived.content?.kind === "image" && derived.content.prompt).toBe("雨夜街头");

    const edge = next.edges.find((item) => item.source.nodeId === initial.nodeId && item.target.nodeId === derived.id);
    expect(edge?.kind).toBe("result");
  });

  test("empty node + new submission → writes into itself, no derived node", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const nodeId = created.nodeId as WorkflowNodeId;
    const next = run(created.workflow, nodeId, submission("queued", { submissionId: "sub_new" }));
    expect(visible(next)).toHaveLength(1);
    const node = visible(next)[0];
    expect(node.status).toBe("generating");
    expect(node.content?.kind === "image" && node.content.submissionId).toBe("sub_new");
  });

  test("explicit deriveToNewNode on an empty source → derived node + result edge, source untouched", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const nodeId = created.nodeId as WorkflowNodeId;
    const next = run(created.workflow, nodeId, submission("queued", { submissionId: "sub_new" }), { deriveToNewNode: true });

    const source = next.nodes.find((node) => node.id === nodeId)!;
    expect(source.status).toBe("default");
    expect(source.content).toBeUndefined();

    const derived = visible(next).find((node) => node.id !== nodeId)!;
    expect(derived.kind).toBe("image");
    expect(derived.status).toBe("generating");
    expect(derived.config?.derivedFrom).toBe(nodeId);
    expect(derived.content?.kind === "image" && derived.content.submissionId).toBe("sub_new");
    const edge = next.edges.find((item) => item.source.nodeId === nodeId && item.target.nodeId === derived.id);
    expect(edge?.kind).toBe("result");
  });

  test("deriveToNewNode without submitted status → stays in place", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const nodeId = created.nodeId as WorkflowNodeId;
    const next = run(created.workflow, nodeId, submission("failed", { error: { code: "x", message: "拒绝" } }), { deriveToNewNode: true });
    expect(visible(next)).toHaveLength(1);
    expect(visible(next)[0].status).toBe("error");
  });

  test("second apply of the same submission stays in place (no double derive)", () => {
    const initial = imageWorkflow({
      kind: "image",
      submissionId: "sub_old",
      url: "https://cdn.example/old.png",
      urls: [{ url: "https://cdn.example/old.png", status: "success" }],
    });
    const first = run(initial.workflow, initial.nodeId, submission("queued", { submissionId: "sub_new" }));
    const derivedId = visible(first).find((node) => node.id !== initial.nodeId)!.id as WorkflowNodeId;
    const second = run(first, derivedId, submission("running", { submissionId: "sub_new", progress: 40 }));
    expect(visible(second)).toHaveLength(2);
    const derived = second.nodes.find((node) => node.id === derivedId)!;
    expect(derived.status).toBe("generating");
    expect(derived.content?.kind === "image" && derived.content.progress).toBe(40);
  });

  test("stray apply routed to the submission owner instead of the stale node", () => {
    const initial = imageWorkflow({
      kind: "image",
      submissionId: "sub_old",
      url: "https://cdn.example/old.png",
      urls: [{ url: "https://cdn.example/old.png", status: "success" }],
    });
    const first = run(initial.workflow, initial.nodeId, submission("queued", { submissionId: "sub_new" }));
    // 过期快照下的游离 apply：nodeId 仍指源节点，但 sub_new 已有持有者 → 重定向。
    const second = run(first, initial.nodeId, submission("running", { submissionId: "sub_new", progress: 55 }));
    expect(visible(second)).toHaveLength(2);
    const source = second.nodes.find((node) => node.id === initial.nodeId)!;
    expect(source.content?.kind === "image" && source.content.submissionId).toBe("sub_old");
    const derived = visible(second).find((node) => node.id !== initial.nodeId)!;
    expect(derived.content?.kind === "image" && derived.content.progress).toBe(55);
  });

  test("edit intent clears sourceAssetIds on derivation", () => {
    const base = imageWorkflow({
      kind: "image",
      submissionId: "sub_old",
      url: "https://cdn.example/old.png",
      urls: [{ url: "https://cdn.example/old.png", status: "success" }],
      assetIds: ["asset_old"],
    });
    const workflow = {
      ...base.workflow,
      nodes: base.workflow.nodes.map((node) => ({ ...node, config: { ...node.config, sourceAssetIds: ["asset_old"] } })),
    };
    const next = run(workflow, base.nodeId, submission("queued", { submissionId: "sub_new" }));
    const source = next.nodes.find((node) => node.id === base.nodeId)!;
    expect(source.config?.sourceAssetIds).toBeUndefined();
    expect(visible(next)).toHaveLength(2);
  });
});

describe("applyComposerSubmissionImpl derivation (G2 input-edge inheritance + pile/spread)", () => {
  const visible = (workflow: WorkflowDocument) => workflow.nodes.filter((node) => node.kind !== "start" && node.kind !== "end");

  function run(workflow: WorkflowDocument, nodeId: WorkflowNodeId, next: ComposerSubmission, options?: Parameters<typeof applyComposerSubmissionImpl>[4]) {
    let current = workflow;
    const setWorkflow = (update: WorkflowDocument | ((value: WorkflowDocument) => WorkflowDocument)) => {
      current = typeof update === "function" ? update(current) : update;
    };
    applyComposerSubmissionImpl({ workflow, setWorkflow, setComposerNodeId: () => undefined, setBanner: () => undefined }, nodeId, next, "雨夜街头", options);
    return current;
  }

  function referencedImageWorkflow() {
    const upstream = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const withSource = addWorkflowNode(upstream.workflow, "image", { x: 500, y: 0 });
    const connected = connectWorkflowNodes(withSource.workflow, upstream.nodeId as WorkflowNodeId, withSource.nodeId as WorkflowNodeId, "reference").workflow;
    const nodeId = withSource.nodeId as WorkflowNodeId;
    return {
      upstreamId: upstream.nodeId as WorkflowNodeId,
      nodeId,
      workflow: {
        ...connected,
        nodes: connected.nodes.map((node) => node.id === nodeId
          ? {
              ...node,
              status: "success" as const,
              content: {
                kind: "image" as const,
                url: "https://cdn.example/old.png",
                urls: [{ url: "https://cdn.example/old.png", status: "success" as const }],
                assetIds: ["asset_old"],
              },
            }
          : node),
      },
    };
  }

  test("derived result node inherits the source's input edges plus one result edge", () => {
    const { workflow, nodeId, upstreamId } = referencedImageWorkflow();
    const next = run(workflow, nodeId, submission("queued", { submissionId: "sub_new" }));

    const derived = visible(next).find((node) => node.id !== nodeId && node.id !== upstreamId)!;
    const inherited = next.edges.filter((edge) => edge.target.nodeId === derived.id);
    const fromUpstream = inherited.find((edge) => edge.source.nodeId === upstreamId);
    const fromSource = inherited.find((edge) => edge.source.nodeId === nodeId);
    expect(fromUpstream?.kind).toBe("reference");
    expect(fromSource?.kind).toBe("result");
    // result 血缘边只有一条——源的入边不被复制成第二条 result。
    expect(inherited.filter((edge) => edge.kind === "result")).toHaveLength(1);
    expect(derived.config?.generateOnce).toBe(true);
    expect(derived.config?.derivedFrom).toBe(nodeId);
    // 源节点的入边原样保留（非破坏式）。
    expect(next.edges.some((edge) => edge.source.nodeId === upstreamId && edge.target.nodeId === nodeId)).toBe(true);
  });

  test("spread layout (default) leaves derived results ungrouped", () => {
    layoutState.value = "spread";
    const { workflow, nodeId } = referencedImageWorkflow();
    const first = run(workflow, nodeId, submission("queued", { submissionId: "sub_a" }));
    const second = run(first, nodeId, submission("queued", { submissionId: "sub_b" }));
    expect(visible(second)).toHaveLength(4);
    expect(second.groups ?? []).toHaveLength(0);
  });

  test("pile layout folds two or more same-source derived results into one collapsed group", () => {
    layoutState.value = "pile";
    try {
      const { workflow, nodeId } = referencedImageWorkflow();
      // 首个派生结果仍铺开（单结果不成堆）。
      const first = run(workflow, nodeId, submission("queued", { submissionId: "sub_a" }));
      expect(first.groups ?? []).toHaveLength(0);

      const second = run(first, nodeId, submission("queued", { submissionId: "sub_b" }));
      const derivedIds = visible(second).filter((node) => node.config?.derivedFrom === nodeId).map((node) => node.id);
      expect(derivedIds).toHaveLength(2);
      const piles = (second.groups ?? []).filter((group) => group.nodeIds.some((id) => derivedIds.includes(id)));
      expect(piles).toHaveLength(1);
      expect(piles[0].collapsed).toBe(true);
      expect(piles[0].nodeIds).toEqual(expect.arrayContaining(derivedIds));

      // 第三次派生加入同一堆叠，不开新组。
      const third = run(second, nodeId, submission("queued", { submissionId: "sub_c" }));
      const allDerived = visible(third).filter((node) => node.config?.derivedFrom === nodeId).map((node) => node.id);
      expect(allDerived).toHaveLength(3);
      const thirdPiles = (third.groups ?? []).filter((group) => group.nodeIds.some((id) => allDerived.includes(id)));
      expect(thirdPiles).toHaveLength(1);
      expect(thirdPiles[0].nodeIds).toEqual(expect.arrayContaining(allDerived));
    } finally {
      layoutState.value = "spread";
    }
  });
});
