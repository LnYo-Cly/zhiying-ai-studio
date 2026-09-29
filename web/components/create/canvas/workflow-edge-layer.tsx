"use client";

import { memo, useState } from "react";

import { edgeKindMeta } from "./canvas-types";
import { buildCurve, getPortPoint } from "./canvas-utils";
import type { WorkflowEdge, WorkflowEdgeId, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";

function WorkflowEdgeLayerImpl({
  edges,
  nodesById,
  selectedEdgeId,
  selectedNodeId,
  onSelectEdge,
  onDeleteEdge,
  onReconnectEdge,
  controlsOnly = false,
  selectedControlsInOverlay = false,
  canvasZoom = 1,
}: {
  edges: WorkflowEdge[];
  nodesById: Map<WorkflowNodeId, WorkflowNode>;
  selectedEdgeId: WorkflowEdgeId | null;
  selectedNodeId: WorkflowNodeId | null;
  onSelectEdge: (edgeId: WorkflowEdgeId) => void;
  onDeleteEdge: (edgeId: WorkflowEdgeId) => void;
  onReconnectEdge?: (edgeId: WorkflowEdgeId) => void;
  controlsOnly?: boolean;
  selectedControlsInOverlay?: boolean;
  canvasZoom?: number;
}) {
  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null);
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
        if (controlsOnly) {
          return selected ? (
            <g key={edge.id}>
              <EdgeControls edgeId={edge.id} source={sourcePoint} target={targetPoint} onDelete={onDeleteEdge} onReconnect={onReconnectEdge} canvasZoom={canvasZoom} />
            </g>
          ) : null;
        }
        // P-ux：选中=白（系统级）；有流=kind 色 + 流动虚线动画（语义色不再被覆盖）
        const strokeColor = selected ? "var(--ik-bright)" : theme.stroke;
        const showControls = selectedControlsInOverlay ? hoveredEdge === edge.id && !selected : hoveredEdge === edge.id || selected;

        return (
          <g key={edge.id} onMouseEnter={() => setHoveredEdge(edge.id)} onMouseLeave={() => setHoveredEdge((current) => current === edge.id ? null : current)}>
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
              strokeWidth={selected ? 2.4 : hoveredEdge === edge.id ? 2.0 : hasFlow ? 1.6 : 1.0}
              strokeLinecap="round"
              strokeDasharray={hasFlow ? "6 4" : selected ? "9 8" : "0"}
              opacity={selected ? 1 : hasFlow ? 0.85 : 0.82}
              data-workflow-edge-path={edge.id}
              style={hasFlow ? { animation: "edge-flow 1s linear infinite" } : undefined}
            />
            {showControls ? <EdgeControls edgeId={edge.id} source={sourcePoint} target={targetPoint} onDelete={onDeleteEdge} onReconnect={onReconnectEdge} canvasZoom={canvasZoom} /> : null}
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

function EdgeControls({ edgeId, source, target, onDelete, onReconnect, canvasZoom }: { edgeId: WorkflowEdgeId; source: { x: number; y: number }; target: { x: number; y: number }; onDelete: (edgeId: WorkflowEdgeId) => void; onReconnect?: (edgeId: WorkflowEdgeId) => void; canvasZoom: number }) {
  return <>
    <EdgeDeleteButton edgeId={edgeId} source={source} target={target} onDelete={onDelete} canvasZoom={canvasZoom} />
    {onReconnect ? <EdgeReconnectButton edgeId={edgeId} source={source} target={target} onReconnect={onReconnect} canvasZoom={canvasZoom} /> : null}
  </>;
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

/** 边中点删除钮（P-ux #4）：hover/选中边时在中点浮出 ×，点击删边。 */
function EdgeDeleteButton({ edgeId, source, target, onDelete, canvasZoom }: { edgeId: WorkflowEdgeId; source: { x: number; y: number }; target: { x: number; y: number }; onDelete: (edgeId: WorkflowEdgeId) => void; canvasZoom: number }) {
  const cx = (source.x + target.x) / 2;
  const cy = (source.y + target.y) / 2;
  const offset = 12 / canvasZoom;
  return (
    <g transform={`translate(${cx - offset} ${cy}) scale(${1 / canvasZoom})`} style={{ cursor: "pointer" }} pointerEvents="all" data-edge-delete={edgeId}
      onClick={(event) => { event.stopPropagation(); onDelete(edgeId); }}>
      <circle r={9} fill="var(--color-surface-toolbar)" stroke="rgba(251,113,133,0.7)" strokeWidth={1.2} />
      <path d="M-3.5 -3.5 L3.5 3.5 M3.5 -3.5 L-3.5 3.5" stroke="#fb7185" strokeWidth={1.6} strokeLinecap="round" />
    </g>
  );
}

/** 边中点重连钮：固定从目标输入口起草，随后选择新的源输出口。 */
function EdgeReconnectButton({ edgeId, source, target, onReconnect, canvasZoom }: { edgeId: WorkflowEdgeId; source: { x: number; y: number }; target: { x: number; y: number }; onReconnect: (edgeId: WorkflowEdgeId) => void; canvasZoom: number }) {
  const cx = (source.x + target.x) / 2 + 12;
  const cy = (source.y + target.y) / 2;
  const offset = 12 / canvasZoom;
  const activate = () => onReconnect(edgeId);
  return (
    <g transform={`translate(${cx - 12 + offset} ${cy}) scale(${1 / canvasZoom})`} style={{ cursor: "pointer" }} pointerEvents="all" role="button" tabIndex={0} aria-label="重连边" data-edge-reconnect={edgeId}
       onClick={(event) => { event.stopPropagation(); activate(); }}
       onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); activate(); } }}>
      <title>重连边</title>
      <circle r={9} fill="var(--color-surface-toolbar)" stroke="rgba(56,189,248,0.85)" strokeWidth={1.2} />
      <path d="M-4 -2.5h7l-2-2 M4 2.5h-7l2 2" fill="none" stroke="#7dd3fc" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}
