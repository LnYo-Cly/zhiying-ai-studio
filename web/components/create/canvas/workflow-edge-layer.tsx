"use client";

import { memo } from "react";

import { edgeKindMeta } from "./canvas-types";
import { buildCurve, getPortPoint } from "./canvas-utils";
import type { WorkflowEdge, WorkflowEdgeId, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";

function WorkflowEdgeLayerImpl({
  edges,
  nodesById,
  selectedEdgeId,
  selectedNodeId,
  onSelectEdge,
}: {
  edges: WorkflowEdge[];
  nodesById: Map<WorkflowNodeId, WorkflowNode>;
  selectedEdgeId: WorkflowEdgeId | null;
  selectedNodeId: WorkflowNodeId | null;
  onSelectEdge: (edgeId: WorkflowEdgeId) => void;
}) {
  return (
    <g>
      <style>{`@keyframes edge-flow { to { stroke-dashoffset: -10; } }`}</style>
      {edges.map((edge) => {
        const source = nodesById.get(edge.source.nodeId);
        const target = nodesById.get(edge.target.nodeId);
        if (!source || !target) return null;

        const sourcePoint = getPortPoint(source, "output");
        const targetPoint = getPortPoint(target, "input");
        const selected = selectedEdgeId === edge.id || selectedNodeId === edge.source.nodeId || selectedNodeId === edge.target.nodeId;
        const theme = edgeKindMeta[edge.kind];
        const hasFlow = source.content != null;
        const strokeColor = selected ? "rgba(56,189,248,1.0)" : hasFlow ? "rgba(56,189,248,0.80)" : theme.stroke;

        return (
          <g key={edge.id}>
            <path
              d={buildCurve(sourcePoint, targetPoint)}
              fill="none"
              stroke="transparent"
              strokeWidth={32}
              pointerEvents="stroke"
              data-workflow-edge={edge.id}
              data-workflow-edge-path={edge.id}
              onClick={(event) => {
                event.stopPropagation();
                onSelectEdge(edge.id);
              }}
              onDoubleClick={(event) => event.stopPropagation()}
            />
            <path
              d={buildCurve(sourcePoint, targetPoint)}
              fill="none"
              stroke={strokeColor}
              strokeWidth={selected ? 2.2 : hasFlow ? 1.6 : 1.0}
              strokeLinecap="round"
              strokeDasharray={hasFlow ? "6 4" : selected ? "9 8" : "0"}
              opacity={selected ? 1 : hasFlow ? 0.85 : 0.82}
              data-workflow-edge-path={edge.id}
              style={hasFlow ? { animation: "edge-flow 1s linear infinite" } : undefined}
            />
            {hasFlow ? (<>
              <circle cx={sourcePoint.x} cy={sourcePoint.y} r={3.2} fill="rgba(56,189,248,0.9)" pointerEvents="none" />
              <circle cx={targetPoint.x} cy={targetPoint.y} r={3.2} fill="rgba(56,189,248,0.9)" pointerEvents="none" />
            </>) : null}
          </g>
        );
      })}
    </g>
  );
}

/** 千节点性能 L0：memo 边界。edges/nodesById 由 commands 层 useMemo 供给，
 * onSelectEdge 由 selection 层 useCallback 供给——三者稳住后 banner 消退等
 * 无关 state 更新不再重渲全部边路径（千边时是最大单项渲染成本）。 */
export const WorkflowEdgeLayer = memo(WorkflowEdgeLayerImpl);
