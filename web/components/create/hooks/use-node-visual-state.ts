"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { WorkflowEdge, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { collectRelatedNodeIds, resolveNodeVisualState, type NodeVisualState } from "../canvas/canvas-utils";

/**
 * 节点视觉态供给（对齐影策 focus/target/selected/related/idle）。
 * target 取连线起草期间指针悬停的节点；related 取选中节点的上下游邻居。
 * 引用拾取模式下：composer 宿主为 focus、其余为 related（沿用既有模式语义）。
 */
export function useNodeVisualState(args: {
  stageEdges: WorkflowEdge[];
  selectedIds: ReadonlySet<WorkflowNodeId>;
  highlightIds: ReadonlySet<WorkflowNodeId>;
  tokenFocusNodeId?: WorkflowNodeId | null;
  composerTargetId: WorkflowNodeId | null;
  referencePickActive: boolean;
  connectionDraftActive: boolean;
}): {
  visualStateFor: (nodeId: WorkflowNodeId) => NodeVisualState;
  onDraftHoverNode: (nodeId: WorkflowNodeId | null) => void;
} {
  const [draftHoverNodeId, setDraftHoverNodeId] = useState<WorkflowNodeId | null>(null);
  useEffect(() => {
    if (!args.connectionDraftActive) setDraftHoverNodeId(null);
  }, [args.connectionDraftActive]);

  const relatedIds = useMemo(
    () => collectRelatedNodeIds(args.stageEdges, args.selectedIds),
    [args.stageEdges, args.selectedIds],
  );

  const visualStateFor = useCallback((nodeId: WorkflowNodeId): NodeVisualState => {
    if (args.referencePickActive) {
      return nodeId === args.composerTargetId ? "focus" : "related";
    }
    return resolveNodeVisualState({
      focus: args.highlightIds.has(nodeId)
        || args.tokenFocusNodeId === nodeId
        || args.composerTargetId === nodeId,
      target: args.connectionDraftActive && draftHoverNodeId === nodeId,
      selected: args.selectedIds.has(nodeId),
      related: relatedIds.has(nodeId),
    });
  }, [args.referencePickActive, args.composerTargetId, args.highlightIds, args.tokenFocusNodeId,
    args.connectionDraftActive, draftHoverNodeId, args.selectedIds, relatedIds]);

  const onDraftHoverNode = useCallback((nodeId: WorkflowNodeId | null) => {
    setDraftHoverNodeId((current) => (current === nodeId ? current : nodeId));
  }, []);

  return { visualStateFor, onDraftHoverNode };
}
