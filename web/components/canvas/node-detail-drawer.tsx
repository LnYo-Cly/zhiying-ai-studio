"use client";

import { useCallback, useState, useRef } from "react";
import { X } from "lucide-react";
import type {
  WorkflowDocument,
  WorkflowNode,
  WorkflowNodeId,
  NodeContent,
} from "@/lib/zhiying/workflow-model";
import { getWorkflowNode, isRenderableNode } from "@/lib/zhiying/workflow-model";
import type { MentionItem } from "@/components/canvas/mention-input";
import type { Route } from "@/lib/zhiying/route-editor";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import type { ScriptAgentBridge } from "@/lib/zhiying/script-doc";
import type { ShotQueueControls } from "@/components/create/hooks/use-shot-queue";
import { renderNodePanel } from "@/components/canvas/node-panel-registry";

/** Expanded node details, opened only from an explicit detail action. */
export interface NodeDetailDrawerProps {
  node: WorkflowNode;
  workflow: WorkflowDocument;
  /** 分镜批量队列（workspace 层挂载，关抽屉继续）。 */
  shotQueue?: ShotQueueControls;
  /** 世界书（G8：style/tone 注入 script 生成的风格段与拆镜上下文）。 */
  worldbook?: WorldbookDocument;
  onClose: () => void;
  onContentChange: (nodeId: WorkflowNodeId, content: NodeContent) => void;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
  onDirectorRouteChange: (nodeId: WorkflowNodeId, route: Route) => void;
  onOpenDirectorDesk: (nodeId: WorkflowNodeId) => void;
  /** 成片 Tab「剪辑」入口：跳工作区剪辑页签（workspace 层接线）。 */
  onOpenEditor?: () => void;
  /** script 节点「设定」tab 的 Agent 就地确认桥（画布 Agent 会话）。 */
  agentBridge?: ScriptAgentBridge;
}

const NODE_KIND_LABELS: Record<string, string> = {
  character: "角色卡",
  scene: "场景卡",
  director: "3D-BOX",
  shot: "分镜",
  image: "图片",
  video: "视频",
  script: "脚本",
  audio: "音频",
  text: "文本",
  "smart-clip": "智能剪辑",
  "frame-analysis": "逐帧拉片",
};

/** script 面板生成 spawn 接线：dispatchScriptSpawn 事件往返（批量队列共用）。 */

export function NodeDetailDrawer({ node, workflow, shotQueue, worldbook, onClose, onContentChange, onLocateNode, onDirectorRouteChange, onOpenDirectorDesk, onOpenEditor, agentBridge }: NodeDetailDrawerProps) {
  const [height, setHeight] = useState(360);
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);

  // Sheet 自带退场动画；不再需要 closing state + setTimeout 猜时长。
  const handleClose = useCallback(() => onClose(), [onClose]);

  // --- resize by dragging the top edge ---
  const onResizeStart = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    dragRef.current = { startY: e.clientY, startH: height };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const delta = dragRef.current.startY - ev.clientY;
      setHeight(Math.max(200, Math.min(window.innerHeight * 0.7, dragRef.current.startH + delta)));
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, [height]);

  // --- compute upstream nodes for REF bar ---
  const upstream = workflow.edges
    .filter((edge) => edge.target.nodeId === node.id)
    .map((edge) => getWorkflowNode(workflow, edge.source.nodeId))
    .filter((n): n is WorkflowNode => Boolean(n));

  const upstreamContent = upstream.map((n) => ({ kind: n.kind, title: n.title, content: n.content }));
  const upstreamReadyCount = upstreamContent.filter((n) => n.content != null).length;

  // Build mention items from all visible canvas nodes (for @ references in panels)
  const mentionItems: MentionItem[] = workflow.nodes
    .filter((n) => isRenderableNode(n) && n.id !== node.id)
    .map((n) => ({
      id: n.id,
      label: n.title,
      kind: n.kind,
      thumbnail: n.content?.kind === "image" ? (n.content.url ?? n.content.base64) : undefined,
    }));

  // data 钩子挂 SheetContent（落 DOM 的 Popup）：Sheet Root 是 context，不渲染元素，挂它等于没挂。
  return (
    <Sheet open onOpenChange={(next) => { if (!next) handleClose(); }}>
      <SheetContent
        data-node-detail-drawer
        side="bottom"
        showCloseButton={false}
        className="flex flex-col gap-0 rounded-t-xl border-t border-line-soft bg-surface-popover p-0 shadow-pop"
        style={{ height, maxHeight: "70vh" }}
      >
      <SheetTitle className="sr-only">节点详情 · {node.title}</SheetTitle>
      {/* resize handle */}
      <div
        className="flex h-1.5 cursor-row-resize touch-none items-center justify-center bg-transparent hover:bg-surface-hover"
        onPointerDown={onResizeStart}
      >
        <div className="h-0.5 w-10 rounded-full bg-line-strong" />
      </div>

      {/* header: node title + close */}
      <div className="flex shrink-0 items-center justify-between px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="rounded border border-line-soft bg-surface-hover px-1.5 py-0.5 text-[10px] font-bold text-ink-muted">
            {NODE_KIND_LABELS[node.kind] || node.kind}
          </span>
          <h3 className="truncate text-sm font-bold text-ink">{node.title}</h3>
        </div>
        <button
          type="button"
          className="grid size-6 place-items-center rounded-md text-ink-floor transition hover:bg-surface-hover hover:text-ink"
          onClick={handleClose}
          aria-label="关闭面板"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* input REF bar */}
      {upstream.length > 0 ? (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-line-soft bg-surface-deep px-4 py-1.5">
          <span className="shrink-0 text-[10px] font-bold text-ink-floor">
            输入节点{upstreamReadyCount > 0 ? ` · ${upstreamReadyCount}/${upstreamContent.length} 已就绪` : ""}
          </span>
          {upstream.map((up) => (
            <button
              key={up.id}
              type="button"
              className="flex shrink-0 items-center gap-1 rounded border border-line-soft bg-surface-card px-2 py-0.5 text-[11px] font-semibold text-ink-muted transition hover:bg-surface-hover hover:text-ink"
              onClick={() => onLocateNode(up.id)}
            >
              {NODE_KIND_LABELS[up.kind] || up.kind} · {up.title}
              {up.content ? <span className="ml-0.5 size-1.5 shrink-0 rounded-full bg-accent-success" title="已有内容" /> : null}
            </button>
          ))}
        </div>
      ) : null}

      {/* type-specific panel content */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {renderNodePanel(node, { workflow, shotQueue, worldbook, onContentChange, mentionItems, onDirectorRouteChange, onOpenDirectorDesk, onOpenEditor, agentBridge })}
      </div>
      </SheetContent>
    </Sheet>
  );
}
