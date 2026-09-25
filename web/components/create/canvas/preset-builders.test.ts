import { describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, getWorkflowNode, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { buildReversePromptPreset, buildVideoPreset, type PresetContext } from "./preset-builders";

function makeCtx() {
  const seeded = addWorkflowNode(createEmptyWorkflow(), "text", { x: 100, y: 100 });
  const ctx: PresetContext = {
    workflow: seeded.workflow,
    sourceNodeId: seeded.nodeId as WorkflowNodeId,
    getNode: getWorkflowNode,
    pushCanvasSnapshot: vi.fn(),
    setWorkflow: vi.fn(),
    setSelectedNodeId: vi.fn(),
    setSelectedEdgeId: vi.fn(),
    setComposerNodeId: vi.fn(),
    setBanner: vi.fn(),
    scrollNodesIntoView: vi.fn(),
  };
  return { ctx, sourceNodeId: seeded.nodeId as WorkflowNodeId };
}

function appliedWorkflow(ctx: PresetContext): WorkflowDocument {
  const calls = vi.mocked(ctx.setWorkflow).mock.calls;
  expect(calls).toHaveLength(1);
  return calls[0][0];
}

describe("preset transactions (G13)", () => {
  test("buildVideoPreset pushes exactly one snapshot and applies nodes+edge+group in one setWorkflow", () => {
    const { ctx, sourceNodeId } = makeCtx();
    buildVideoPreset(ctx);

    // 一次预设 = 一次撤销事务：快照只能推一次，工作流只能整体提交一次。
    expect(ctx.pushCanvasSnapshot).toHaveBeenCalledTimes(1);
    const next = appliedWorkflow(ctx);

    const insertedId = vi.mocked(ctx.setComposerNodeId).mock.calls[0]?.[0] as WorkflowNodeId;
    expect(insertedId).toBeTruthy();
    expect(insertedId).not.toBe(sourceNodeId);

    // 新节点带初始 video content，源节点原样保留。
    const inserted = getWorkflowNode(next, insertedId);
    expect(inserted?.kind).toBe("video");
    expect(inserted?.content?.kind).toBe("video");
    expect(getWorkflowNode(next, sourceNodeId)).toBeTruthy();

    // 连线 与 分组 都在同一次提交里。
    expect(next.edges.some((edge) => edge.source.nodeId === sourceNodeId && edge.target.nodeId === insertedId)).toBe(true);
    const group = (next.groups ?? []).find((item) => item.nodeIds.includes(insertedId));
    expect(group?.title).toContain("预设-");
    expect(group?.nodeIds).toContain(sourceNodeId);

    // 选中态与滚动定位跟随同一次操作。
    expect(ctx.setSelectedNodeId).toHaveBeenCalledWith(insertedId);
    expect(ctx.scrollNodesIntoView).toHaveBeenCalledWith(next, [sourceNodeId, insertedId]);
  });

  test("buildReversePromptPreset pushes exactly one snapshot and applies text node + group atomically", () => {
    const seeded = addWorkflowNode(createEmptyWorkflow(), "image", { x: 60, y: 60 });
    const ctx: PresetContext = {
      workflow: seeded.workflow,
      sourceNodeId: seeded.nodeId as WorkflowNodeId,
      getNode: getWorkflowNode,
      pushCanvasSnapshot: vi.fn(),
      setWorkflow: vi.fn(),
      setSelectedNodeId: vi.fn(),
      setSelectedEdgeId: vi.fn(),
      setComposerNodeId: vi.fn(),
      setBanner: vi.fn(),
      scrollNodesIntoView: vi.fn(),
    };
    buildReversePromptPreset(ctx);

    expect(ctx.pushCanvasSnapshot).toHaveBeenCalledTimes(1);
    const next = appliedWorkflow(ctx);
    const insertedId = vi.mocked(ctx.setComposerNodeId).mock.calls[0]?.[0] as WorkflowNodeId;
    expect(getWorkflowNode(next, insertedId)?.kind).toBe("text");
    expect(next.edges.some((edge) => edge.source.nodeId === ctx.sourceNodeId && edge.target.nodeId === insertedId)).toBe(true);
    expect((next.groups ?? []).find((item) => item.nodeIds.includes(insertedId))?.nodeIds).toContain(ctx.sourceNodeId);
  });

  test("a missing source node is a no-op: no snapshot, no workflow write", () => {
    const { ctx } = makeCtx();
    ctx.sourceNodeId = "node_gone" as WorkflowNodeId;
    buildVideoPreset(ctx);
    buildReversePromptPreset(ctx);
    expect(ctx.pushCanvasSnapshot).not.toHaveBeenCalled();
    expect(ctx.setWorkflow).not.toHaveBeenCalled();
  });
});
