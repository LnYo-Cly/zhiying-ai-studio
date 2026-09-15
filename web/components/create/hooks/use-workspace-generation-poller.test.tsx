/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { useWorkspaceGenerationPoller } from "@/components/create/hooks/use-workspace-generation-poller";
import { getComposerSubmission } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";

vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  getComposerSubmission: vi.fn(),
  cancelComposerSubmission: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function Harness({
  workflow,
  apply,
  retry,
}: {
  workflow: ReturnType<typeof createEmptyWorkflow>;
  apply: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string) => void;
  retry?: (nodeId: WorkflowNodeId, imageIndex?: number) => void;
}) {
  useWorkspaceGenerationPoller({
    workflow,
    setBanner: () => undefined,
    setComposerNodeId: () => undefined,
    setSelectedNodeId: () => undefined,
    applyComposerSubmission: apply,
    retryComposerSubmission: retry,
  });
  return null;
}

function generatingWorkflow(submissionId = "sub_1") {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  const nodeId = created.nodeId as WorkflowNodeId;
  return {
    workflow: {
      ...created.workflow,
      nodes: created.workflow.nodes.map((node) => node.id === nodeId
        ? { ...node, status: "generating" as const, content: { kind: "image" as const, prompt: "雨夜", submissionId } }
        : node),
    },
    nodeId,
  };
}

async function advanceTimers(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await act(async () => { await Promise.resolve(); });
}

describe("useWorkspaceGenerationPoller", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    vi.mocked(getComposerSubmission).mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  test("polls generating nodes after composer would unmount", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "text", { x: 0, y: 0 });
    const nodeId = created.nodeId as WorkflowNodeId;
    const workflow = {
      ...created.workflow,
      nodes: created.workflow.nodes.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              status: "generating" as const,
              content: { kind: "text" as const, body: "", submissionId: "sub_1", status: "running", progress: 10 },
            }
          : node,
      ),
    };
    const apply = vi.fn();
    vi.mocked(getComposerSubmission).mockResolvedValue({
      submissionId: "sub_1",
      status: "running",
      modality: "text",
      reservedCredits: 1,
      progress: 55,
    });

    await act(async () => {
      root.render(<Harness workflow={workflow} apply={apply} />);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(getComposerSubmission).toHaveBeenCalledWith("sub_1");
    expect(apply).toHaveBeenCalled();
    const submission = apply.mock.calls[0]?.[1] as ComposerSubmission;
    expect(submission.progress).toBe(55);
  });

  test("fails and stops after five consecutive polling errors", async () => {
    const { workflow } = generatingWorkflow();
    const apply = vi.fn();
    vi.mocked(getComposerSubmission).mockRejectedValue(new Error("404"));

    await act(async () => { root.render(<Harness workflow={workflow} apply={apply} />); });
    await advanceTimers(250);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await advanceTimers(2000);
    }

    expect(getComposerSubmission).toHaveBeenCalledTimes(5);
    const failure = apply.mock.calls.at(-1)?.[1] as ComposerSubmission;
    expect(failure.status).toBe("failed");
    expect(failure.error?.message).toBe("生成任务已失效（结果丢失）");
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(getComposerSubmission).toHaveBeenCalledTimes(5);
  });

  test("resets the error count after a successful response", async () => {
    const { workflow } = generatingWorkflow();
    const apply = vi.fn();
    vi.mocked(getComposerSubmission)
      .mockRejectedValueOnce(new Error("temporary-1"))
      .mockRejectedValueOnce(new Error("temporary-2"))
      .mockRejectedValueOnce(new Error("temporary-3"))
      .mockResolvedValueOnce({ submissionId: "sub_1", status: "running", modality: "image", reservedCredits: 1 })
      .mockRejectedValue(new Error("temporary-after-success"));

    await act(async () => { root.render(<Harness workflow={workflow} apply={apply} />); });
    await advanceTimers(250);
    await advanceTimers(2000);
    await advanceTimers(2000);
    await advanceTimers(2000);
    await advanceTimers(900);
    await advanceTimers(2000);
    await advanceTimers(2000);
    await advanceTimers(2000);

    expect(getComposerSubmission).toHaveBeenCalledTimes(8);
    expect(apply.mock.calls.some((call) => (call[1] as ComposerSubmission).error?.message === "生成任务已失效（结果丢失）")).toBe(false);
  });

  test("dispatches direct and per-image retry events to the workspace callback", async () => {
    const { workflow, nodeId } = generatingWorkflow();
    const errorWorkflow = {
      ...workflow,
      nodes: workflow.nodes.map((node) => node.id === nodeId
        ? {
            ...node,
            status: "error" as const,
            content: {
              kind: "image" as const,
              prompt: "雨夜",
              urls: [
                { url: "https://cdn.example/one.png", status: "success" as const },
                { url: "", status: "error" as const },
              ],
            },
          }
        : node),
    };
    const retry = vi.fn();

    await act(async () => { root.render(<Harness workflow={errorWorkflow} apply={vi.fn()} retry={retry} />); });
    await act(async () => {
      window.dispatchEvent(new CustomEvent("zhiying:canvas-retry-generation", { detail: { nodeId, mode: "direct" } }));
      window.dispatchEvent(new CustomEvent("zhiying:canvas-retry-image", { detail: { nodeId, index: 1 } }));
    });

    expect(retry).toHaveBeenNthCalledWith(1, nodeId);
    expect(retry).toHaveBeenNthCalledWith(2, nodeId, 1);
  });
});
