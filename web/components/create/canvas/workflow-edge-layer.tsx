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
        // P-ux：选中=白（系统级）；有流=kind 色 + 流动虚线动画（语义色不再被覆盖）
        const strokeColor = selected ? "rgba(255,255,255,0.95)" : theme.stroke;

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
            <ArrowMarker to={targetPoint} from={sourcePoint} color={strokeColor} />
            {hasFlow ? (<>
              <circle cx={sourcePoint.x} cy={sourcePoint.y} r={3.2} fill={theme.stroke} pointerEvents="none" />
              <circle cx={targetPoint.x} cy={targetPoint.y} r={3.2} fill={theme.stroke} pointerEvents="none" />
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

/** 方向箭头（P-ux）：终点前 12px 沿切线方向的小箭头（ComfyUI/React Flow 基线）。 */
function ArrowMarker({ to, from, color }: { to: { x: number; y: number }; from: { x: number; y: number }; color: string }) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const tip = { x: to.x - Math.cos(angle) * 2, y: to.y - Math.sin(angle) * 2 };
  const base = { x: tip.x - Math.cos(angle) * 12, y: tip.y - Math.sin(angle) * 12 };
  const normal = { x: Math.sin(angle) * 4, y: -Math.cos(angle) * 4 };
  const points = `${tip.x},${tip.y} ${base.x + normal.x},${base.y + normal.y} ${base.x - normal.x},${base.y - normal.y}`;
  return <polygon points={points} fill={color} opacity={0.9} pointerEvents="none" />;
}
