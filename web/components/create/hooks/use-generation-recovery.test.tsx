/** @vitest-environment jsdom */

import { act, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { useGenerationRecovery, INTERRUPTED_GENERATION_DETAILS } from "@/components/create/hooks/use-generation-recovery";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function Harness({ workflow, onChange }: { workflow: WorkflowDocument; onChange: Dispatch<SetStateAction<WorkflowDocument>> }) {
  useGenerationRecovery({
    workflow,
    setWorkflow: (update) => onChange(typeof update === "function" ? update(workflow) : update),
    workflowLoadedRef: { current: true },
  });
  return null;
}

describe("useGenerationRecovery", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  test("turns an orphaned generating node into an interrupted error once", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const orphaned = {
      ...created.workflow,
      nodes: created.workflow.nodes.map((node) => node.id === created.nodeId
        ? { ...node, status: "generating" as const, content: { kind: "image" as const, prompt: "雨夜" } }
        : node),
    };
    let current = orphaned;
    const onChange = (update: WorkflowDocument | ((value: WorkflowDocument) => WorkflowDocument)) => {
      current = typeof update === "function" ? update(current) : update;
    };

    await act(async () => {
      root.render(<Harness workflow={orphaned} onChange={onChange} />);
    });

    const recovered = current.nodes.find((node) => node.id === created.nodeId);
    expect(recovered?.status).toBe("error");
    expect(recovered?.errorDetails).toBe(INTERRUPTED_GENERATION_DETAILS);
  });

  test("leaves a generating node with a submission id for the poller", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const active = {
      ...created.workflow,
      nodes: created.workflow.nodes.map((node) => node.id === created.nodeId
        ? { ...node, status: "generating" as const, content: { kind: "image" as const, submissionId: "sub_1" } }
        : node),
    };
    let current = active;
    const onChange = (update: WorkflowDocument | ((value: WorkflowDocument) => WorkflowDocument)) => {
      current = typeof update === "function" ? update(current) : update;
    };

    await act(async () => {
      root.render(<Harness workflow={active} onChange={onChange} />);
    });

    expect(current.nodes.find((node) => node.id === created.nodeId)?.status).toBe("generating");
  });

  test("also recovers an orphan that arrives after the initial workspace render", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const clean = created.workflow;
    const orphaned = {
      ...clean,
      nodes: clean.nodes.map((node) => node.id === created.nodeId
        ? { ...node, status: "generating" as const, content: { kind: "image" as const, prompt: "远端雨夜" } }
        : node),
    };
    let current = clean;
    const onChange = (update: WorkflowDocument | ((value: WorkflowDocument) => WorkflowDocument)) => {
      current = typeof update === "function" ? update(current) : update;
    };

    await act(async () => {
      root.render(<Harness workflow={clean} onChange={onChange} />);
    });
    await act(async () => {
      root.render(<Harness workflow={orphaned} onChange={onChange} />);
    });

    const recovered = current.nodes.find((node) => node.id === created.nodeId);
    expect(recovered?.status).toBe("error");
    expect(recovered?.errorDetails).toBe(INTERRUPTED_GENERATION_DETAILS);
  });
});
