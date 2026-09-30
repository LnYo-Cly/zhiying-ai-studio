"use client";

import { memo } from "react";

import { buildCurve, getPortPoint } from "./canvas-utils";
import { getPersistedEdgeInvalidReason } from "@/lib/zhiying/workflow-model";
import type { WorkflowEdge, WorkflowEdgeId, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";

function WorkflowEdgeLayerImpl({
  edges,
  nodesById,
  selectedEdgeId,
  selectedNodeId,
  focusedEdgeId,
  onSelectEdge,
  onDeleteEdge,
  onReconnectEdge,
  controlsOnly = false,
  selectedControlsInOverlay = false,
}: {
  edges: WorkflowEdge[];
  nodesById: Map<WorkflowNodeId, WorkflowNode>;
  selectedEdgeId: WorkflowEdgeId | null;
  selectedNodeId: WorkflowNodeId | null;
  /** I 引用语法：composer token 点选的高亮边——走选中视觉但不抢真实选择态/控件。 */
  focusedEdgeId?: WorkflowEdgeId | null;
  onSelectEdge: (edgeId: WorkflowEdgeId) => void;
  onDeleteEdge: (edgeId: WorkflowEdgeId) => void;
  onReconnectEdge?: (edgeId: WorkflowEdgeId) => void;
  controlsOnly?: boolean;
  selectedControlsInOverlay?: boolean;
}) {
  return (
    <g>
      {edges.map((edge) => {
        const source = nodesById.get(edge.source.nodeId);
        const target = nodesById.get(edge.target.nodeId);
        if (!source || !target) return null;

        const sourcePoint = getPortPoint(source, "output");
        const targetPoint = getPortPoint(target, "input");
        const edgeSelected = selectedEdgeId === edge.id || focusedEdgeId === edge.id;
        const adjacent = !edgeSelected && (selectedNodeId === edge.source.nodeId || selectedNodeId === edge.target.nodeId);
        // 能力注册表（H）：新规则下不合法的旧边照常渲染并标记——虚线 + 悬停提示原因。
        const invalidReason = getPersistedEdgeInvalidReason(nodesById, edges, edge);
        if (controlsOnly) {
          return edgeSelected ? (
            <g key={edge.id} data-edge-selected="">
              <EdgeControls edgeId={edge.id} source={sourcePoint} target={targetPoint} onDelete={onDeleteEdge} onReconnect={onReconnectEdge} />
            </g>
          ) : null;
        }
        // 悬停态不走 React state：命中区 pointerenter/leave 在 <g> 上写
        // data-edge-hover，强调描边/流光/控件全部由 globals.css 的选择器开合。
        const renderControls = !selectedControlsInOverlay || !edgeSelected;
        return (
          <g
            key={edge.id}
            data-edge-id={edge.id}
            {...(edgeSelected ? { "data-edge-selected": "" } : {})}
            {...(adjacent ? { "data-edge-adjacent": "" } : {})}
            {...(invalidReason ? { "data-edge-invalid": "" } : {})}
            onPointerEnter={(event) => event.currentTarget.setAttribute("data-edge-hover", "")}
            onPointerLeave={(event) => event.currentTarget.removeAttribute("data-edge-hover")}
          >
            {invalidReason ? <title>{`连线已失效：${invalidReason}`}</title> : null}
            <path
              d={buildCurve(sourcePoint, targetPoint)}
              fill="none"
              stroke="transparent"
              strokeWidth={12}
              vectorEffect="non-scaling-stroke"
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
              className="edge-base"
              d={buildCurve(sourcePoint, targetPoint)}
              fill="none"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              data-workflow-edge-path={edge.id}
            />
            <path
              className="edge-flow"
              d={buildCurve(sourcePoint, targetPoint)}
              fill="none"
              strokeWidth={2.2}
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              strokeDasharray="16 118"
              pointerEvents="none"
              data-workflow-edge-path={edge.id}
            />
            <circle className="edge-dot" cx={sourcePoint.x} cy={sourcePoint.y} r={2} pointerEvents="none" />
            <circle className="edge-dot" cx={targetPoint.x} cy={targetPoint.y} r={2} pointerEvents="none" />
            {renderControls ? (
              <g className="edge-controls">
                <EdgeControls edgeId={edge.id} source={sourcePoint} target={targetPoint} onDelete={onDeleteEdge} onReconnect={onReconnectEdge} />
              </g>
            ) : null}
            <EdgeArrow to={targetPoint} from={sourcePoint} />
          </g>
        );
      })}
    </g>
  );
}

function EdgeControls({ edgeId, source, target, onDelete, onReconnect }: { edgeId: WorkflowEdgeId; source: { x: number; y: number }; target: { x: number; y: number }; onDelete: (edgeId: WorkflowEdgeId) => void; onReconnect?: (edgeId: WorkflowEdgeId) => void }) {
  return <>
    <EdgeDeleteButton edgeId={edgeId} source={source} target={target} onDelete={onDelete} />
    {onReconnect ? <EdgeReconnectButton edgeId={edgeId} source={source} target={target} onReconnect={onReconnect} /> : null}
  </>;
}

/** 千节点性能 L0：memo 边界。edges/nodesById 由 commands 层 useMemo 供给，
 * onSelectEdge 由 selection 层 useCallback 供给——三者稳住后 banner 消退等
 * 无关 state 更新不再重渲全部边路径（千边时是最大单项渲染成本）。 */
export const WorkflowEdgeLayer = memo(WorkflowEdgeLayerImpl);

/** 方向箭头（P-ux）：终点前 12px 沿切线方向的小箭头（ComfyUI/React Flow 基线）。
 *  屏幕恒定尺寸：用 --canvas-inv-zoom 反缩放，不随画布倍率变大变小。 */
function EdgeArrow({ to, from }: { to: { x: number; y: number }; from: { x: number; y: number } }) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const tip = { x: to.x - Math.cos(angle) * 2, y: to.y - Math.sin(angle) * 2 };
  return (
    <g
      className="edge-arrow"
      pointerEvents="none"
      style={{ transform: `translate(${tip.x}px, ${tip.y}px) rotate(${(angle * 180) / Math.PI}deg) scale(var(--canvas-inv-zoom, 1))` }}
    >
      <polygon points="0,0 -12,4 -12,-4" />
    </g>
  );
}

/** 边中点删除钮（P-ux #4）：悬停/选中边时在中点浮出 ×，点击删边。
 *  反缩放走 --canvas-inv-zoom CSS 变量：缩放 live 帧逐帧生效，不等 React 提交。 */
function EdgeDeleteButton({ edgeId, source, target, onDelete }: { edgeId: WorkflowEdgeId; source: { x: number; y: number }; target: { x: number; y: number }; onDelete: (edgeId: WorkflowEdgeId) => void }) {
  const cx = (source.x + target.x) / 2;
  const cy = (source.y + target.y) / 2;
  return (
    <g style={{ transform: `translate(calc(${cx}px - 12px * var(--canvas-inv-zoom, 1)), ${cy}px) scale(var(--canvas-inv-zoom, 1))`, cursor: "pointer" }} pointerEvents="all" data-edge-delete={edgeId}
      onClick={(event) => { event.stopPropagation(); onDelete(edgeId); }}>
      <circle r={9} fill="var(--color-surface-toolbar)" stroke="rgba(251,113,133,0.7)" strokeWidth={1.2} />
      <path d="M-3.5 -3.5 L3.5 3.5 M3.5 -3.5 L-3.5 3.5" stroke="#fb7185" strokeWidth={1.6} strokeLinecap="round" />
    </g>
  );
}

/** 边中点重连钮：固定从目标输入口起草，随后选择新的源输出口。 */
function EdgeReconnectButton({ edgeId, source, target, onReconnect }: { edgeId: WorkflowEdgeId; source: { x: number; y: number }; target: { x: number; y: number }; onReconnect: (edgeId: WorkflowEdgeId) => void }) {
  const cx = (source.x + target.x) / 2 + 12;
  const cy = (source.y + target.y) / 2;
  const activate = () => onReconnect(edgeId);
  return (
    <g style={{ transform: `translate(calc(${cx}px - 12px + 12px * var(--canvas-inv-zoom, 1)), ${cy}px) scale(var(--canvas-inv-zoom, 1))`, cursor: "pointer" }} pointerEvents="all" role="button" tabIndex={0} aria-label="重连边" data-edge-reconnect={edgeId}
       onClick={(event) => { event.stopPropagation(); activate(); }}
       onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); activate(); } }}>
      <title>重连边</title>
      <circle r={9} fill="var(--color-surface-toolbar)" stroke="var(--color-canvas-emphasis)" strokeWidth={1.2} />
      <path d="M-4 -2.5h7l-2-2 M4 2.5h-7l2 2" fill="none" stroke="var(--color-canvas-emphasis)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}
