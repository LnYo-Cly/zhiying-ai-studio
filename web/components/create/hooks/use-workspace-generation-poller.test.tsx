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
}: {
  workflow: ReturnType<typeof createEmptyWorkflow>;
  apply: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string) => void;
}) {
  useWorkspaceGenerationPoller({
    workflow,
    setBanner: () => undefined,
    setComposerNodeId: () => undefined,
      setSelectedNodeId: () => undefined,
    applyComposerSubmission: apply,
  });
  return null;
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
});
