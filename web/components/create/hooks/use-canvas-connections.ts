"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { addWorkflowNode, connectWorkflowNodes, countNodeInputs, getConnectionBlockReason, getWorkflowNode, getWorkflowNodeTemplate, nodeCapability, removeWorkflowEdge, type WorkflowDocument, type WorkflowEdgeId, type WorkflowNodeId, type WorkflowNodeKind, type WorkflowPortSide, type WorkflowPoint } from "@/lib/zhiying/workflow-model";
import { isCanvasComposerNode } from "@/components/canvas/node-local-composer-types";
import type { QuickConnectOption } from "@/components/canvas/node-quick-connect-panel";
import { getNodeDisplayLabel } from "../canvas/director-desk-utils";
import { buildPreviewCurve, getPortPoint, getSpawnPosition } from "../canvas/canvas-utils";
import { CANVAS_CREATABLE_NODE_KINDS, nodeKindMeta, type ConnectionDraft, type ConnectionPreview, type QuickConnectRequest } from "../canvas/canvas-types";

type Args = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setSelectedEdgeId: Dispatch<SetStateAction<`edge_${string}` | null>>;
  setMenuOpen: (open: boolean) => void;
  setComposerNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  pushCanvasSnapshot: () => void;
  setBanner: (value: string) => void;
  getNodeTitle: (workflow: WorkflowDocument, nodeId: WorkflowNodeId) => string;
  toCanvasPoint: (clientX: number, clientY: number) => WorkflowPoint;
  scrollNodesIntoView: (workflow: WorkflowDocument, nodeIds: Iterable<WorkflowNodeId>) => void;
  readOnly?: boolean;
};

export function useCanvasConnections({ workflow, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setMenuOpen, setComposerNodeId, pushCanvasSnapshot, setBanner, getNodeTitle, toCanvasPoint, scrollNodesIntoView, readOnly }: Args) {
  const [connectionDraft, setConnectionDraft] = useState<ConnectionDraft | null>(null);
  const [connectionPreview, setConnectionPreview] = useState<ConnectionPreview | null>(null);
  const [quickConnect, setQuickConnect] = useState<QuickConnectRequest | null>(null);
  const [pendingPortDraft, setPendingPortDraft] = useState<{ nodeId: WorkflowNodeId; side: WorkflowPortSide; startX: number; startY: number } | null>(null);
  const suppressPortClickRef = useRef(false);
  const connectionPointerHadDraftRef = useRef(false);
  /** 快连面板打开时刻：拖放手势的 trailing click 会被指针捕获重定向到端口按钮（面板外），
   * Base UI 当外部按下直接关面板——关闭侧用此时间戳留 350ms 宽限（见 useStageStabilizedProps）。 */
  const quickConnectOpenedAtRef = useRef(0);

  // 千节点性能 L0：端口回调进 WorkflowNodeCard memo 链，useCallback 化。
  const beginConnectionDraft = useCallback((nodeId: WorkflowNodeId, side: WorkflowPortSide) => {
    setConnectionDraft((current) => current ?? { nodeId, side }); setSelectedNodeId(nodeId); setSelectedEdgeId(null); setMenuOpen(false);
  }, [setConnectionDraft, setSelectedNodeId, setSelectedEdgeId, setMenuOpen]);

  const beginEdgeReconnect = useCallback((edgeId: WorkflowEdgeId) => {
    if (readOnly) return;
    const edge = workflow.edges.find((item) => item.id === edgeId);
    if (!edge) return;
    setPendingPortDraft(null);
    setQuickConnect(null);
    setConnectionPreview(null);
    setConnectionDraft({ nodeId: edge.target.nodeId, side: edge.target.side, replaceEdgeId: edge.id });
    setSelectedNodeId(edge.target.nodeId);
    setSelectedEdgeId(null);
    setComposerNodeId(null);
    setMenuOpen(false);
    setBanner("已选目标输入口，请再点一个输出口完成重连。");
  }, [readOnly, workflow, setConnectionPreview, setConnectionDraft, setQuickConnect, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setMenuOpen, setBanner]);

  const isLegalConnectionTarget = useCallback((nodeId: WorkflowNodeId, side: WorkflowPortSide) => {
    if (!connectionDraft || connectionDraft.nodeId === nodeId || connectionDraft.side === side) return false;
    const sourceNodeId = connectionDraft.side === "output" ? connectionDraft.nodeId : nodeId;
    const targetNodeId = connectionDraft.side === "input" ? connectionDraft.nodeId : nodeId;
    return getConnectionBlockReason(workflow, sourceNodeId, targetNodeId) === null;
  }, [connectionDraft, workflow]);

  const completeConnection = useCallback((draft: ConnectionDraft, nodeId: WorkflowNodeId, side: WorkflowPortSide) => {
    if (draft.nodeId === nodeId && draft.side === side) { setConnectionDraft(null); setConnectionPreview(null); setBanner("已取消连线。"); return; }
    if (draft.side === side) { setConnectionDraft({ nodeId, side, replaceEdgeId: draft.replaceEdgeId }); setConnectionPreview(null); setBanner(side === "output" ? "已切换源输出口。" : "已切换目标输入口。"); return; }
    const source = draft.side === "output" ? draft : { nodeId, side }; const target = draft.side === "input" ? draft : { nodeId, side };
    if (source.nodeId === target.nodeId) { setConnectionDraft(null); setConnectionPreview(null); setBanner("同一个节点不能自连。"); return; }
    const nextWorkflow = draft.replaceEdgeId ? removeWorkflowEdge(workflow, draft.replaceEdgeId) : workflow;
    const edgeCountBefore = nextWorkflow.edges.length; const result = connectWorkflowNodes(nextWorkflow, source.nodeId, target.nodeId); const duplicate = Boolean(result.edgeId) && result.workflow.edges.length === edgeCountBefore;
    if (result.edgeId && !duplicate) pushCanvasSnapshot();
    setWorkflow(result.workflow); setConnectionDraft(null); setConnectionPreview(null); setSelectedNodeId(result.edgeId ? null : target.nodeId); setSelectedEdgeId(result.edgeId ?? null);
    setBanner(!result.edgeId ? (getConnectionBlockReason(workflow, source.nodeId, target.nodeId) ?? "连接失败，请重试。") : duplicate ? "这两个节点已经连接，无需重复添加。" : `已连接 ${getNodeTitle(result.workflow, source.nodeId)} → ${getNodeTitle(result.workflow, target.nodeId)}。`);
  }, [workflow, pushCanvasSnapshot, setWorkflow, setConnectionDraft, setConnectionPreview, setSelectedNodeId, setSelectedEdgeId, setBanner, getNodeTitle]);

  const handlePortClick = useCallback((nodeId: WorkflowNodeId, side: WorkflowPortSide) => {
    if (suppressPortClickRef.current) { suppressPortClickRef.current = false; return; }
    if (!connectionDraft) { beginConnectionDraft(nodeId, side); setConnectionPreview(null); setBanner(side === "output" ? "已选输出口，请再点一个输入口。" : "已选输入口，请再点一个输出口。"); return; }
    completeConnection(connectionDraft, nodeId, side);
  }, [suppressPortClickRef, connectionDraft, beginConnectionDraft, completeConnection, setConnectionPreview, setBanner]);

  // 快连选项按注册表合法性收窄：只列能连到锚点（或承接锚点输出）的可建 kind。
  const quickConnectOptions: QuickConnectOption[] = useMemo(() => {
    const anchor = quickConnect ? getWorkflowNode(workflow, quickConnect.anchorNodeId) : null;
    const anchorCap = nodeCapability(anchor?.kind);
    return CANVAS_CREATABLE_NODE_KINDS
      .filter((kind) => {
        if (!quickConnect || !anchor || !anchorCap) return Boolean(!quickConnect);
        const kindCap = nodeCapability(kind);
        if (!kindCap) return false;
        if (quickConnect.anchorSide === "output") {
          return anchorCap.produces !== null && kindCap.accepts.includes(anchorCap.produces);
        }
        return kindCap.produces !== null && anchorCap.accepts.includes(kindCap.produces)
          && countNodeInputs(workflow, anchor.id) < anchorCap.maxInputs;
      })
      .map((kind) => { const meta = nodeKindMeta[kind]; const template = getWorkflowNodeTemplate(kind); return { kind, label: meta.label, hint: template?.menuHint ?? meta.label, icon: meta.icon }; });
  }, [quickConnect, workflow]);

  function handleQuickConnectPick(kind: WorkflowNodeKind) {
    if (readOnly) { setQuickConnect(null); setConnectionDraft(null); setConnectionPreview(null); return; } // 只读模式：不创建节点
    const request = quickConnect; if (!request) return;
    const anchorNode = getWorkflowNode(workflow, request.anchorNodeId);
    if (!anchorNode) { setQuickConnect(null); setConnectionDraft(null); setConnectionPreview(null); return; }
    pushCanvasSnapshot(); const position = getSpawnPosition(kind, anchorNode, workflow, request.position); const isOutputAnchor = request.anchorSide === "output";
    const inserted = isOutputAnchor ? addWorkflowNode(workflow, kind, position, { connectFromNodeId: anchorNode.id, status: "default" }) : addWorkflowNode(workflow, kind, position, { status: "default" });
    let nextWorkflow = inserted.workflow;
    if (!isOutputAnchor && inserted.nodeId) { const wired = connectWorkflowNodes(nextWorkflow, inserted.nodeId, anchorNode.id); if (wired.edgeId) nextWorkflow = wired.workflow; }
    setWorkflow(nextWorkflow);
    if (inserted.nodeId) { const insertedNode = getWorkflowNode(nextWorkflow, inserted.nodeId); setSelectedNodeId(inserted.nodeId); setSelectedEdgeId(null); setComposerNodeId(isCanvasComposerNode(insertedNode) ? inserted.nodeId : null); setBanner(`已创建并连接 ${getNodeDisplayLabel(kind)} 节点。`); scrollNodesIntoView(nextWorkflow, [anchorNode.id, inserted.nodeId]); }
    setQuickConnect(null); setConnectionDraft(null); setConnectionPreview(null);
  }

  const handlePortPointerDown = useCallback((nodeId: WorkflowNodeId, side: WorkflowPortSide, event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); suppressPortClickRef.current = false; connectionPointerHadDraftRef.current = Boolean(connectionDraft);
    if (connectionDraft) { setConnectionPreview({ nodeId: connectionDraft.nodeId, side: connectionDraft.side, ...toCanvasPoint(event.clientX, event.clientY) }); return; }
    setPendingPortDraft({ nodeId, side, startX: event.clientX, startY: event.clientY });
  }, [connectionDraft, toCanvasPoint, setConnectionPreview, setPendingPortDraft]);

  useConnectionPointerEffects({ workflow, pendingPortDraft, connectionPreview, connectionDraft, setPendingPortDraft, setConnectionPreview, setConnectionDraft, setQuickConnect, quickConnectOpenedAtRef, beginConnectionDraft, completeConnection, isLegalConnectionTarget, toCanvasPoint, setBanner, suppressPortClickRef, connectionPointerHadDraftRef });
  return { connectionDraft, setConnectionDraft, connectionPreview, setConnectionPreview, quickConnect, setQuickConnect, quickConnectOpenedAtRef, quickConnectOptions, beginConnectionDraft, beginEdgeReconnect, isLegalConnectionTarget, handlePortClick, handlePortPointerDown, handleQuickConnectPick };
}

function useConnectionPointerEffects({ workflow, pendingPortDraft, connectionPreview, connectionDraft, setPendingPortDraft, setConnectionPreview, setConnectionDraft, setQuickConnect, quickConnectOpenedAtRef, beginConnectionDraft, completeConnection, isLegalConnectionTarget, toCanvasPoint, setBanner, suppressPortClickRef, connectionPointerHadDraftRef }: { workflow: WorkflowDocument; pendingPortDraft: { nodeId: WorkflowNodeId; side: WorkflowPortSide; startX: number; startY: number } | null; connectionPreview: ConnectionPreview | null; connectionDraft: ConnectionDraft | null; setPendingPortDraft: Dispatch<SetStateAction<{ nodeId: WorkflowNodeId; side: WorkflowPortSide; startX: number; startY: number } | null>>; setConnectionPreview: Dispatch<SetStateAction<ConnectionPreview | null>>; setConnectionDraft: Dispatch<SetStateAction<ConnectionDraft | null>>; setQuickConnect: Dispatch<SetStateAction<QuickConnectRequest | null>>; quickConnectOpenedAtRef: { current: number }; beginConnectionDraft: (nodeId: WorkflowNodeId, side: WorkflowPortSide) => void; completeConnection: (draft: ConnectionDraft, nodeId: WorkflowNodeId, side: WorkflowPortSide) => void; isLegalConnectionTarget: (nodeId: WorkflowNodeId, side: WorkflowPortSide) => boolean; toCanvasPoint: (x: number, y: number) => WorkflowPoint; setBanner: (value: string) => void; suppressPortClickRef: { current: boolean }; connectionPointerHadDraftRef: { current: boolean } }) {
  const PORT_DRAG_THRESHOLD_PX = 4;
  useEffect(() => {
    if (!pendingPortDraft) return;
    const draft = pendingPortDraft;
    function move(event: PointerEvent) { if (Math.hypot(event.clientX - draft.startX, event.clientY - draft.startY) < PORT_DRAG_THRESHOLD_PX) return; beginConnectionDraft(draft.nodeId, draft.side); setConnectionPreview({ nodeId: draft.nodeId, side: draft.side, ...toCanvasPoint(event.clientX, event.clientY) }); setPendingPortDraft(null); setBanner("拖拽到另一个端口连接。"); }
    function up() { setPendingPortDraft(null); }
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up, { once: true }); return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [pendingPortDraft]);
  useEffect(() => {
    // 只有拖拽仍在进行（草稿未清）时预览线才跟随指针；拖到空白打开快连面板后
    // draft 已清、preview 仍在，此时线只做静态锚定——若继续挂 pointermove，
    // 线会一路跟随鼠标而不是停在面板释放点。
    if (!connectionPreview || !connectionDraft) return;
    // 预览线走 DOM 直写（与节点拖拽同族）：此前每帧 setConnectionPreview 全树重渲
    // + effect 因 preview 变化反复重挂监听器。preview 只承载生命周期（创建/结束），
    // 指针端点每帧直写 data-connection-preview-path/dot 的 d/cx/cy。
    const preview = connectionPreview;
    let frame = 0;
    let pending: { x: number; y: number } | null = null;
    // C12：拖线悬停目标高亮——data-connect-hover 随 move 挂/换，up 与清理路径统一摘除。
    let hoveredCard: HTMLElement | null = null;
    function setHover(card: HTMLElement | null) {
      if (card === hoveredCard) return;
      hoveredCard?.removeAttribute("data-connect-hover");
      hoveredCard = card;
      hoveredCard?.setAttribute("data-connect-hover", "");
    }
    function clearHover() { setHover(null); }
    function flush() {
      frame = 0;
      if (!pending) return;
      const point = pending;
      pending = null;
      const node = getWorkflowNode(workflow, preview.nodeId);
      const pathEl = document.querySelector<SVGPathElement>("[data-connection-preview-path]");
      const dotEl = document.querySelector<SVGCircleElement>("[data-connection-preview-dot]");
      if (node && pathEl) pathEl.setAttribute("d", buildPreviewCurve(getPortPoint(node, preview.side), point, preview.side));
      if (dotEl) { dotEl.setAttribute("cx", String(point.x)); dotEl.setAttribute("cy", String(point.y)); }
    }
    function move(event: PointerEvent) {
      pending = toCanvasPoint(event.clientX, event.clientY);
      if (!frame) frame = window.requestAnimationFrame(flush);
      const card = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-node-card]") ?? null;
      const cardId = card?.dataset.nodeId as WorkflowNodeId | undefined;
      // H：只高亮注册表意义上的合法目标（类型矩阵 + 输入上限一并生效）。
      const hoverSide: WorkflowPortSide = connectionDraft?.side === "output" ? "input" : "output";
      setHover(cardId && cardId !== preview.nodeId && connectionDraft && isLegalConnectionTarget(cardId, hoverSide) ? card : null);
    }
    function up(event: PointerEvent) {
      clearHover();
      const port = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-workflow-port]");
      if (port && connectionDraft) {
        const nodeId = port.dataset.nodeId as WorkflowNodeId | undefined; const side = port.dataset.portSide as WorkflowPortSide | undefined;
        if (nodeId && side) { if (nodeId === connectionDraft.nodeId && side === connectionDraft.side) { const hadDraft = connectionPointerHadDraftRef.current; if (hadDraft) suppressPortClickRef.current = true; setConnectionPreview(null); setConnectionDraft(hadDraft ? null : connectionDraft); if (hadDraft) setBanner("已取消连线。"); return; } if (!isLegalConnectionTarget(nodeId, side)) { suppressPortClickRef.current = true; setConnectionPreview(null); const src = connectionDraft.side === "output" ? connectionDraft.nodeId : nodeId; const tgt = connectionDraft.side === "input" ? connectionDraft.nodeId : nodeId; const reason = getConnectionBlockReason(workflow, src, tgt); setConnectionDraft(null); setBanner(reason ?? "目标端口不可连接，已取消连线。"); return; } suppressPortClickRef.current = true; completeConnection(connectionDraft, nodeId, side); return; }
      }
      const element = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
      if (connectionDraft && !element?.closest("[data-node-card],[data-menu],[data-node-local-composer],[data-quick-connect-panel]")) { suppressPortClickRef.current = true; quickConnectOpenedAtRef.current = Date.now(); setQuickConnect({ anchorNodeId: connectionDraft.nodeId, anchorSide: connectionDraft.side, position: toCanvasPoint(event.clientX, event.clientY) }); // LibTV §三.06：面板打开期间保留源节点到面板的蓝色预览线（此前释放即清，反馈断裂）
      setConnectionPreview({ nodeId: connectionDraft.nodeId, side: connectionDraft.side, ...toCanvasPoint(event.clientX, event.clientY) }); setConnectionDraft(null); setBanner("已放开到空白处，选择要创建并连接的节点。"); return; }
      setConnectionPreview(null); setConnectionDraft(null); setBanner("未连接到端口，已取消连线。");
    }
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up, { once: true }); return () => { if (frame) window.cancelAnimationFrame(frame); clearHover(); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [connectionPreview, connectionDraft, workflow, completeConnection, isLegalConnectionTarget, toCanvasPoint, setBanner, setQuickConnect, setConnectionPreview, setConnectionDraft, suppressPortClickRef, connectionPointerHadDraftRef]);
}
