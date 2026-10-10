"use client";

import { memo } from "react";

import { buildCurve, getPortPoint } from "./canvas-utils";
import { getPersistedEdgeInvalidReason } from "@/lib/zhiying/workflow-model";
import type { WorkflowEdge, WorkflowEdgeId, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";

/** 渐变 id 清洗（与影策同规则）：edge id 只保留URL 与选择器安全字符。 */
function gradientIdFor(edgeId: WorkflowEdgeId): string {
  return `canvas-flow-${edgeId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

function WorkflowEdgeLayerImpl({
  edges,
  nodesById,
  selectedEdgeId,
  selectedNodeId,
  focusedEdgeId,
  onSelectEdge,
}: {
  edges: WorkflowEdge[];
  nodesById: Map<WorkflowNodeId, WorkflowNode>;
  selectedEdgeId: WorkflowEdgeId | null;
  selectedNodeId: WorkflowNodeId | null;
  /** I 引用语法：composer token 点选的高亮边——走选中视觉但不抢真实选择态。 */
  focusedEdgeId?: WorkflowEdgeId | null;
  onSelectEdge: (edgeId: WorkflowEdgeId) => void;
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
        const pathD = buildCurve(sourcePoint, targetPoint);
        const gradientId = gradientIdFor(edge.id);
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
            <defs>
              <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={sourcePoint.x} y1={sourcePoint.y} x2={targetPoint.x} y2={targetPoint.y}>
                <stop offset="0%" className="edge-grad-start" />
                <stop offset="48%" className="edge-grad-mid" />
                <stop offset="100%" className="edge-grad-end" />
              </linearGradient>
              {/* 流光头部的软化渐变：两端透明、中间亮，避免短划线看起来是硬色块。 */}
              <linearGradient id={`${gradientId}-comet`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" className="edge-grad-comet-edge" />
                <stop offset="45%" className="edge-grad-comet-mid" />
                <stop offset="100%" className="edge-grad-comet-edge" />
              </linearGradient>
            </defs>
            {/* 光晕只在强调态可见（CSS visibility 开合，未绘制时不进 blur 开销）。 */}
            <path
              className="edge-halo"
              d={pathD}
              strokeWidth="8"
              vectorEffect="non-scaling-stroke"
              fill="none"
              strokeLinecap="round"
              style={{ pointerEvents: "none" }}
            />
            {/* 16px 透明命中区：点击选中；右键冒泡到视口层开菜单（不 stopPropagation）。 */}
            <path
              d={pathD}
              fill="none"
              stroke="transparent"
              strokeWidth={16}
              vectorEffect="non-scaling-stroke"
              pointerEvents="stroke"
              data-workflow-edge={edge.id}
              data-workflow-edge-path={edge.id}
              style={{ cursor: "pointer" }}
              onClick={(event) => {
                event.stopPropagation();
                onSelectEdge(edge.id);
              }}
              onDoubleClick={(event) => event.stopPropagation()}
            />
            <path
              className="edge-base"
              d={pathD}
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
              data-workflow-edge-path={edge.id}
            />
            <path
              className="edge-main"
              d={pathD}
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
              data-workflow-edge-path={edge.id}
            />
            <circle className="edge-dot" cx={sourcePoint.x} cy={sourcePoint.y} pointerEvents="none" />
            <circle className="edge-dot" cx={targetPoint.x} cy={targetPoint.y} pointerEvents="none" />
            <path
              className="edge-flow"
              d={pathD}
              stroke={`url(#${gradientId})`}
              strokeWidth="2.2"
              vectorEffect="non-scaling-stroke"
              strokeDasharray="18 26"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
              data-workflow-edge-path={edge.id}
            />
            {/* 流光：一小段高亮沿路径跑。周期与虚线流动刻意不同（2.1s vs 1.25s），
                两者错拍才像有光在走；同频会锁成一条整体平移的虚线。 */}
            <path
              className="edge-comet"
              d={pathD}
              stroke={`url(#${gradientId}-comet)`}
              strokeWidth="2.6"
              vectorEffect="non-scaling-stroke"
              strokeDasharray="16 118"
              fill="none"
              strokeLinecap="round"
              pointerEvents="none"
              data-workflow-edge-path={edge.id}
            />
          </g>
        );
      })}
    </g>
  );
}

/** 千节点性能 L0：memo 边界。edges/nodesById 由 commands 层 useMemo 供给，
 * onSelectEdge 由 selection 层 useCallback 供给——三者稳住后 banner 消退等
 * 无关 state 更新不再重渲全部边路径（千边时是最大单项渲染成本）。
 * 悬停态不走 React state：命中区 pointerenter/leave 在 <g> 上写
 * data-edge-hover，强调描边/流光/光晕全部由 globals.css 的选择器开合。 */
export const WorkflowEdgeLayer = memo(WorkflowEdgeLayerImpl);
