"use client";

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type { WorkflowDocument, WorkflowNode } from "@/lib/zhiying/workflow-model";

export const INTERRUPTED_GENERATION_DETAILS = "生成已中断（会话已结束）";

function hasSubmissionId(node: WorkflowNode) {
  const content = node.content;
  return Boolean(content && "submissionId" in content && typeof content.submissionId === "string" && content.submissionId);
}

export function useGenerationRecovery({
  workflow,
  setWorkflow,
  workflowLoadedRef,
}: {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  workflowLoadedRef: { current: boolean };
}) {
  const recoveredRef = useRef(false);

  useEffect(() => {
    const hasInterruptedGeneration = workflow.nodes.some((node) => node.status === "generating" && !hasSubmissionId(node));
    if (!workflowLoadedRef.current || recoveredRef.current || !hasInterruptedGeneration) return;
    recoveredRef.current = true;
    setWorkflow((current) => {
      let changed = false;
      const nodes = current.nodes.map((node) => {
        if (node.status !== "generating" || hasSubmissionId(node)) return node;
        changed = true;
        return { ...node, status: "error" as const, errorDetails: INTERRUPTED_GENERATION_DETAILS };
      });
      return changed ? { ...current, updatedAt: new Date().toISOString(), nodes } : current;
    });
  }, [setWorkflow, workflow, workflowLoadedRef]);
}
