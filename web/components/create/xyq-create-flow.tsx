"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Box,
  Boxes,
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  Copy,
  Film,
  Folder,
  HelpCircle,
  ImageIcon,
  Library,
  Link2,
  Maximize2,
  Music,
  MoveRight,
  PanelRight,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Type,
  Upload,
  UserRound,
  Trash2,
  WandSparkles,
  X,
} from "lucide-react";
import { type ComponentType, type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import {
  addWorkflowNode,
  connectWorkflowNodes,
  createSeedWorkflow,
  describeWorkflowEdgeKind,
  getWorkflowEdge,
  getWorkflowNode,
  getWorkflowNodeEdges,
  getWorkflowNodeTemplate,
  getWorkflowVisibleEdges,
  getWorkflowVisibleNodes,
  removeWorkflowEdge,
  removeWorkflowNode,
  serializeWorkflow,
  workflowNodeTemplates,
  type WorkflowDocument,
  type WorkflowEdge,
  type WorkflowEdgeId,
  type WorkflowEdgeKind,
  type WorkflowNode,
  type WorkflowNodeId,
  type WorkflowNodeKind,
  type WorkflowPortSide,
  type WorkflowPoint,
} from "@/lib/zhiying/workflow-model";

const nodeMenu = [
  { label: "角色卡", sub: "全剧新角色、已有角色新形象", icon: UserRound, img: "/_design-refs/xyq/cards/card-1.png" },
  { label: "场景卡", sub: "地点、光线、镜头空间", icon: Boxes, img: "/_design-refs/xyq/cards/card-4.png" },
  { label: "分镜脚本", sub: "脚本拆镜、镜头节奏", icon: Clapperboard, img: "/_design-refs/xyq/cards/card-3.png" },
  { label: "3D导演台", sub: "站位、姿态、机位、参考帧", icon: Box, img: "/_design-refs/xyq/cards/card-4.png" },
  { label: "图片节点", sub: "图生图、三视图、风格参考", icon: ImageIcon, img: "/_design-refs/liblib/image-node.png" },
  { label: "视频生成", sub: "Seedance / Kling 候选", icon: Film, img: "/_design-refs/xyq/cards/card-2.png" },
  { label: "音频", sub: "对白、环境声、BGM", icon: Music, img: "/_design-refs/xyq/short-drama-agent-list.png" },
  { label: "文本", sub: "提示词、旁白、备注", icon: Type, img: "/_design-refs/xyq/home-1440.png" },
];

const tabs = ["生成参数", "参考资产", "快选结果"] as const;
type InspectorTab = (typeof tabs)[number];

type ConnectionDraft = {
  nodeId: WorkflowNodeId;
  side: WorkflowPortSide;
  replaceEdgeId?: WorkflowEdgeId;
};

type DragDraft = {
  nodeId: WorkflowNodeId;
  title: string;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
  moved: boolean;
};

type InspectorAsset = {
  src: string;
  title: string;
  meta: string;
};

type DirectorDeskCapture = {
  dataUrl: string;
  fileName: string;
};

type DirectorDeskInput = {
  id: WorkflowNodeId;
  kind: WorkflowNodeKind;
  title: string;
  summary: string;
  assets: string[];
};

type DirectorDeskContext = {
  prompt: string;
  inputs: DirectorDeskInput[];
  panorama?: {
    edgeId: WorkflowEdgeId;
    sourceNodeId: WorkflowNodeId;
    imageUrl: string;
    fileName: string;
  };
  outputTargetTitle: string;
};

type DirectorDeskState = {
  nodeId: WorkflowNodeId;
  captures: DirectorDeskCapture[];
  ready: boolean;
};

type ConnectionPreview = {
  nodeId: WorkflowNodeId;
  side: WorkflowPortSide;
  x: number;
  y: number;
};

const canvasHelp = "先点输出口，再点输入口；也可以反过来。";
const defaultPrompt = "雨夜天台短剧，角色在护栏边回头，镜头缓慢推进。";

const nodeKindMeta = {
  character: { label: "角色", icon: UserRound, port: "bg-[#4dd7e8]", badge: "border-[#c9edf1] bg-[#effbfc] text-[#16717b]", shell: "border-[#ececec] bg-white/92", selected: "border-[#8fdfe9] ring-2 ring-[#68d7e8]/20", preview: "from-[#eefbfc] to-white" },
  scene: { label: "场景", icon: Boxes, port: "bg-[#6ee7b7]", badge: "border-[#d6f4e6] bg-[#f1fbf6] text-[#16734e]", shell: "border-[#ececec] bg-white/92", selected: "border-[#86dfbd] ring-2 ring-[#6ee7b7]/20", preview: "from-[#f0fbf6] to-white" },
  shot: { label: "分镜", icon: Clapperboard, port: "bg-[#a78bfa]", badge: "border-[#e4ddff] bg-[#f7f4ff] text-[#6652b9]", shell: "border-[#ececec] bg-white/92", selected: "border-[#b6a4fb] ring-2 ring-[#a78bfa]/20", preview: "from-[#f7f4ff] to-white" },
  image: { label: "图片", icon: ImageIcon, port: "bg-[#fbbf24]", badge: "border-[#f5e2af] bg-[#fff9e8] text-[#8a5a00]", shell: "border-[#ececec] bg-white/92", selected: "border-[#f7cf62] ring-2 ring-[#fbbf24]/20", preview: "from-[#fff8e5] to-white" },
  director: { label: "3D", icon: Box, port: "bg-[#111827]", badge: "border-[#d7d7dc] bg-[#f4f4f5] text-[#27272a]", shell: "border-[#ececec] bg-white/92", selected: "border-[#111827] ring-2 ring-[#111827]/10", preview: "from-[#f4f4f5] to-white" },
  video: { label: "视频", icon: Film, port: "bg-[#8b5cf6]", badge: "border-[#ded5ff] bg-[#f6f2ff] text-[#6545c3]", shell: "border-[#ececec] bg-white/92", selected: "border-[#9f86f8] ring-2 ring-[#8b5cf6]/20", preview: "from-[#f6f2ff] to-white" },
  script: { label: "思考", icon: Type, port: "bg-[#d4d4d8]", badge: "border-[#e7e7ea] bg-[#f7f7f8] text-[#5f6368]", shell: "border-[#ececec] bg-white/92", selected: "border-[#b9b9c0] ring-2 ring-[#a1a1aa]/20", preview: "from-[#f7f7f8] to-white" },
} satisfies Record<Exclude<WorkflowNodeKind, "start" | "end">, {
  label: string;
  icon: ComponentType<{ className?: string }>;
  port: string;
  badge: string;
  shell: string;
  selected: string;
  preview: string;
}>;

const edgeKindMeta = {
  reference: { stroke: "rgba(196,196,196,0.60)", badge: "border-zinc-200 bg-zinc-50 text-zinc-500" },
  continuity: { stroke: "rgba(124,58,237,0.86)", badge: "border-violet-200 bg-violet-50 text-violet-700" },
  compose: { stroke: "rgba(196,196,196,0.58)", badge: "border-zinc-200 bg-zinc-50 text-zinc-500" },
  result: { stroke: "rgba(124,58,237,0.86)", badge: "border-violet-200 bg-violet-50 text-violet-700" },
} satisfies Record<WorkflowEdgeKind, { stroke: string; badge: string }>;

export function XyqCreateFlow({ prompt }: { prompt: string }) {
  const cleanPrompt = prompt.trim() || defaultPrompt;
  const seedWorkflow = useMemo(() => createSeedWorkflow(cleanPrompt), [cleanPrompt]);
  const [workflow, setWorkflow] = useState<WorkflowDocument>(seedWorkflow);
  const [selectedNodeId, setSelectedNodeId] = useState<WorkflowNodeId | null>(() => getDefaultSelectedNodeId(seedWorkflow));
  const [selectedEdgeId, setSelectedEdgeId] = useState<WorkflowEdgeId | null>(null);
  const [connectionDraft, setConnectionDraft] = useState<ConnectionDraft | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchorNodeId, setMenuAnchorNodeId] = useState<WorkflowNodeId | null>(null);
  const [menuPosition, setMenuPosition] = useState<WorkflowPoint | null>(null);
  const [dragDraft, setDragDraft] = useState<DragDraft | null>(null);
  const [connectionPreview, setConnectionPreview] = useState<ConnectionPreview | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>(tabs[0]);
  const [workflowJsonOpen, setWorkflowJsonOpen] = useState(false);
  const [banner, setBanner] = useState(canvasHelp);
  const [directorDesk, setDirectorDesk] = useState<DirectorDeskState | null>(null);
  const canvasRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setWorkflow(seedWorkflow);
    setSelectedNodeId(getDefaultSelectedNodeId(seedWorkflow));
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setMenuOpen(false);
    setMenuAnchorNodeId(null);
    setMenuPosition(null);
    setDragDraft(null);
    setConnectionPreview(null);
    setInspectorTab(tabs[0]);
    setWorkflowJsonOpen(false);
    setDirectorDesk(null);
    setBanner(canvasHelp);
  }, [seedWorkflow]);

  const visibleNodes = getWorkflowVisibleNodes(workflow);
  const visibleEdges = getWorkflowVisibleEdges(workflow);
  const workflowJson = serializeWorkflow(workflow);
  const selectedNode = selectedNodeId ? getWorkflowNode(workflow, selectedNodeId) : undefined;
  const selectedEdge = selectedEdgeId ? getWorkflowEdge(workflow, selectedEdgeId) : undefined;
  const selectedConnections = selectedNode ? getWorkflowNodeEdges(workflow, selectedNode.id) : null;
  const nodeMap = new Map(visibleNodes.map((node) => [node.id, node] as const));
  const mockAccountCredits = 88; // ponytail: mock badge until billing lands.
  const statusLine = connectionDraft
    ? `${connectionDraft.side === "output" ? "输出" : "输入"} · ${getNodeTitle(workflow, connectionDraft.nodeId)}${connectionDraft.replaceEdgeId ? " · 重连" : ""}`
    : banner;

  function clearWorkspaceSelection() {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setConnectionPreview(null);
    setMenuOpen(false);
    setMenuAnchorNodeId(null);
    setMenuPosition(null);
    setBanner("已清空选中状态。");
  }

  function openMenu(anchorNodeId?: WorkflowNodeId | null, position?: WorkflowPoint | null) {
    const anchor = anchorNodeId ?? selectedNodeId;
    setMenuAnchorNodeId(anchor ?? null);
    setMenuPosition(position ?? null);
    setMenuOpen(true);
    if (anchor) {
      setSelectedNodeId(anchor);
      setSelectedEdgeId(null);
    }
  }

  function selectNode(nodeId: WorkflowNodeId) {
    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    setMenuOpen(false);
  }

  function openDirectorDesk(nodeId: WorkflowNodeId) {
    const context = buildDirectorDeskContext(workflow, nodeId);

    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    setMenuOpen(false);
    setConnectionDraft(null);
    setDirectorDesk({ nodeId, captures: [], ready: false });
    setBanner(`已进入 3D 导演台，已准备 ${context.inputs.length} 个上游资产。`);
  }

  function closeDirectorDesk() {
    setDirectorDesk(null);
    setBanner("已返回画布。");
  }

  function receiveDirectorDeskCaptures(nodeId: WorkflowNodeId, captures: DirectorDeskCapture[]) {
    if (captures.length === 0) return;

    const captureAssets = captures.map((capture) => capture.dataUrl);
    const captureFiles = captures.map((capture) => capture.fileName);

    setDirectorDesk((current) => (current ? { ...current, captures } : current));
    setWorkflow((current) => {
      const downstreamVideoNodeIds = new Set(getDownstreamVideoNodeIds(current, nodeId));
      const directorTitle = getNodeTitle(current, nodeId);

      return {
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => {
          if (node.id === nodeId) {
            return {
              ...node,
              status: "success",
              metrics: [
                { label: "参考帧", value: String(captures.length) },
                { label: "工程", value: "已连接" },
              ],
              preview: {
                ...node.preview,
                assets: captureAssets,
                caption: `${captures.length} 张 3D 参考帧`,
              },
              config: {
                ...node.config,
                captureCount: captures.length,
                lastCaptureFile: captureFiles[0] ?? "director-desk-capture.png",
                referenceFrames: captureFiles,
                outputTarget: getDirectorOutputTargetTitle(current, nodeId),
              },
            };
          }

          if (downstreamVideoNodeIds.has(node.id)) {
            return {
              ...node,
              status: node.status === "generating" ? node.status : "active",
              metrics: [
                { label: "3D参考", value: String(captures.length) },
                ...node.metrics.filter((metric) => metric.label !== "3D参考").slice(0, 1),
              ],
              preview: {
                ...node.preview,
                assets: captureAssets,
                caption: `${captures.length} 张 3D 参考帧已接入`,
              },
              config: {
                ...node.config,
                directorReferenceCount: captures.length,
                directorReferenceFrames: captureFiles,
                directorReferenceSource: directorTitle,
              },
            };
          }

          return node;
        }),
      };
    });
    setBanner(`已从 3D 导演台接收 ${captures.length} 张参考图，并同步到下游视频节点。`);
  }

  function selectEdge(edgeId: WorkflowEdgeId) {
    setSelectedEdgeId(edgeId);
    setSelectedNodeId(null);
    setMenuOpen(false);
  }

  function toCanvasPoint(clientX: number, clientY: number) {
    const rect = canvasRootRef.current?.getBoundingClientRect();
    if (!rect) {
      return { x: clientX, y: clientY };
    }

    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  function beginConnectionDraft(nodeId: WorkflowNodeId, side: WorkflowPortSide) {
    setConnectionDraft((current) => current ?? { nodeId, side });
    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    setMenuOpen(false);
  }

  function insertNode(kind: Exclude<WorkflowNodeKind, "start" | "end">) {
    const anchorNode = menuAnchorNodeId ? getWorkflowNode(workflow, menuAnchorNodeId) : selectedNode;
    const anchorVisible = anchorNode && isRenderableNode(anchorNode) ? anchorNode : undefined;
    const position = getSpawnPosition(kind, anchorVisible, workflow, menuPosition);
    const inserted = addWorkflowNode(workflow, kind, position, { connectFromNodeId: anchorVisible?.id, status: "default" });

    setWorkflow(inserted.workflow);
    if (inserted.nodeId) {
      setSelectedNodeId(inserted.nodeId);
      setSelectedEdgeId(null);
      setBanner(anchorVisible ? `已从 ${anchorVisible.title} 插入 ${getNodeDisplayLabel(kind)}。` : `已插入 ${getNodeDisplayLabel(kind)}。`);
    }
    setMenuOpen(false);
    setMenuAnchorNodeId(null);
    setMenuPosition(null);
    setConnectionDraft(null);
  }

  function duplicateNode(nodeId: WorkflowNodeId) {
    const node = getWorkflowNode(workflow, nodeId);
    if (!node || !isRenderableNode(node)) {
      return;
    }

    const kind = node.kind as Exclude<WorkflowNodeKind, "start" | "end">;
    const duplicated = addWorkflowNode(workflow, kind, { x: Math.min(node.box.x + 120, 1230), y: Math.min(node.box.y + 48, 820) }, {
      title: `${node.title} 副本`,
      subtitle: node.subtitle,
      summary: node.summary,
      detail: node.detail,
      tags: [...node.tags],
      metrics: node.metrics.map((metric) => ({ ...metric })),
      preview: {
        kind: node.preview.kind,
        assets: node.preview.assets ? [...node.preview.assets] : undefined,
        text: node.preview.text,
        caption: node.preview.caption,
        scores: node.preview.scores ? node.preview.scores.map((score) => ({ ...score })) : undefined,
      },
      config: { ...node.config },
      status: "default",
    });

    setWorkflow(duplicated.workflow);
    setSelectedNodeId(duplicated.nodeId ?? nodeId);
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setBanner(`已复制 ${node.title}。`);
  }

  function updateNodeStatus(nodeId: WorkflowNodeId, status: WorkflowNode["status"], note: string) {
    setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => (node.id === nodeId ? { ...node, status } : node)),
    }));
    setBanner(note);
  }

  function deleteSelection() {
    if (selectedEdgeId && selectedEdge) {
      setWorkflow((current) => removeWorkflowEdge(current, selectedEdge.id));
      setSelectedEdgeId(null);
      setSelectedNodeId(selectedEdge.source.nodeId);
      setConnectionDraft(null);
      setBanner(`已删除连线 ${selectedEdge.label}。`);
      return true;
    }

    if (selectedNodeId && selectedNode && isRenderableNode(selectedNode)) {
      setWorkflow((current) => removeWorkflowNode(current, selectedNode.id));
      const fallback = visibleNodes.find((node) => node.id !== selectedNode.id)?.id ?? null;
      setSelectedNodeId(fallback);
      setSelectedEdgeId(null);
      setConnectionDraft(null);
      setBanner(`已删除节点 ${selectedNode.title}。`);
      return true;
    }

    return false;
  }

  function toggleReconnectSelectedEdge() {
    if (!selectedEdge) return;

    setConnectionDraft({ nodeId: selectedEdge.source.nodeId, side: "output", replaceEdgeId: selectedEdge.id });
    setConnectionPreview(null);
    setSelectedEdgeId(null);
    setSelectedNodeId(selectedEdge.source.nodeId);
    setBanner(`正在重连 ${selectedEdge.label}。请点新的输入口。`);
  }

  function handlePortClick(nodeId: WorkflowNodeId, side: WorkflowPortSide) {
    if (!connectionDraft) {
      beginConnectionDraft(nodeId, side);
      setConnectionPreview(null);
      setBanner(side === "output" ? "已选输出口，请再点一个输入口。" : "已选输入口，请再点一个输出口。");
      return;
    }

    if (connectionDraft.nodeId === nodeId && connectionDraft.side === side) {
      setConnectionDraft(null);
      setConnectionPreview(null);
      setBanner("已取消连线。");
      return;
    }

    if (connectionDraft.side === side) {
      setConnectionDraft({ nodeId, side, replaceEdgeId: connectionDraft.replaceEdgeId });
      setConnectionPreview(null);
      setBanner(side === "output" ? "已切换源输出口。" : "已切换目标输入口。");
      return;
    }

    const source = connectionDraft.side === "output" ? connectionDraft : { nodeId, side };
    const target = connectionDraft.side === "input" ? connectionDraft : { nodeId, side };

    if (source.nodeId === target.nodeId) {
      setConnectionDraft(null);
      setBanner("同一个节点不能自连。");
      return;
    }

    let nextWorkflow = workflow;
    if (connectionDraft.replaceEdgeId) {
      nextWorkflow = removeWorkflowEdge(nextWorkflow, connectionDraft.replaceEdgeId);
    }

    const result = connectWorkflowNodes(nextWorkflow, source.nodeId, target.nodeId);
    setWorkflow(result.workflow);
    setConnectionDraft(null);
    setConnectionPreview(null);
    setSelectedNodeId(target.nodeId);
    setSelectedEdgeId(null);
    setBanner(result.edgeId ? `已连接 ${getNodeTitle(result.workflow, source.nodeId)} → ${getNodeTitle(result.workflow, target.nodeId)}。` : "连接失败，请重试。");
  }

  function handlePortPointerDown(nodeId: WorkflowNodeId, side: WorkflowPortSide, event: React.PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || isInteractiveElement(event.target)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    beginConnectionDraft(nodeId, side);
    setConnectionPreview({
      nodeId,
      side,
      ...toCanvasPoint(event.clientX, event.clientY),
    });
    setBanner("拖拽到另一个端口连接。");
  }

  async function copyWorkflowJson() {
    await navigator.clipboard.writeText(workflowJson);
    setBanner("已复制 workflow JSON。");
  }

  function triggerMockGenerateCandidates() {
    if (selectedNode) {
      const referenceCount = selectedNode.kind === "video" ? Number(selectedNode.config.directorReferenceCount ?? 0) : 0;
      updateNodeStatus(
        selectedNode.id,
        "generating",
        referenceCount > 0
          ? `已带入 ${referenceCount} 张 3D 参考帧生成视频候选（mock）。`
          : `已为 ${selectedNode.title} 生成候选（mock）。`
      );
      return;
    }

    setBanner("已生成候选（mock）。");
  }

  function triggerMockQuickAccept() {
    if (selectedNode) {
      updateNodeStatus(selectedNode.id, "success", `已快速采用 ${selectedNode.title}（mock）。`);
      return;
    }

    setBanner("已快速采用当前方案（mock）。");
  }

  function handleBackgroundClick(event: React.MouseEvent<HTMLElement>) {
    if (!isBlankCanvasEvent(event)) return;
    clearWorkspaceSelection();
  }

  function handleCanvasDoubleClick(event: React.MouseEvent<HTMLElement>) {
    if (!isBlankCanvasEvent(event)) return;

    const rect = event.currentTarget.getBoundingClientRect();
    const position = {
      x: clamp(event.clientX - rect.left, 16, Math.max(16, rect.width - 376)),
      y: clamp(event.clientY - rect.top, 16, Math.max(16, rect.height - 520)),
    };

    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setConnectionPreview(null);
    openMenu(null, position);
    setBanner("已从空白画布打开节点菜单。");
  }

  function startNodeDrag(nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLElement>) {
    if (event.button !== 0 || isInteractiveElement(event.target)) return;

    const node = getWorkflowNode(workflow, nodeId);
    if (!node || !isRenderableNode(node)) return;

    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    setMenuOpen(false);
    setConnectionDraft(null);
    setDragDraft({
      nodeId,
      title: node.title,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: node.box.x,
      startY: node.box.y,
      moved: false,
    });
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target;
      const element = target instanceof HTMLElement ? target : null;
      const isTyping = element?.tagName === "INPUT" || element?.tagName === "TEXTAREA" || element?.tagName === "SELECT" || element?.isContentEditable;
      if (isTyping) return;

      if (event.key === "Escape") {
        event.preventDefault();
        clearWorkspaceSelection();
        return;
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        if (deleteSelection()) event.preventDefault();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  useEffect(() => {
    if (!dragDraft) return;
    const draft = dragDraft;

    function handlePointerMove(event: PointerEvent) {
      const dx = event.clientX - draft.startClientX;
      const dy = event.clientY - draft.startClientY;
      const moved = draft.moved || Math.abs(dx) > 3 || Math.abs(dy) > 3;
      const x = clamp(Math.round(draft.startX + dx), 16, 1500);
      const y = clamp(Math.round(draft.startY + dy), 16, 860);

      setWorkflow((current) => moveWorkflowNode(current, draft.nodeId, { x, y }));
      if (moved !== draft.moved) {
        setDragDraft((current) => (current ? { ...current, moved } : current));
      }
    }

    function handlePointerUp() {
      if (draft.moved) {
        setBanner(`已移动 ${draft.title}。`);
      }
      setDragDraft(null);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [dragDraft]);

  useEffect(() => {
    if (!connectionPreview) return;

    function handlePointerMove(event: PointerEvent) {
      setConnectionPreview((current) => {
        if (!current) {
          return current;
        }

        return {
          ...current,
          ...toCanvasPoint(event.clientX, event.clientY),
        };
      });
    }

    function handlePointerUp() {
      setConnectionPreview(null);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [connectionPreview]);

  return (
    <main className="relative h-screen overflow-hidden bg-[#e9e9e7] text-[#202124]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(255,255,255,0.48),transparent_38%),linear-gradient(rgba(255,255,255,0.10)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.10)_1px,transparent_1px)] bg-[size:auto,54px_54px,54px_54px]" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.28),rgba(216,216,214,0.30))]" />

      <div className="absolute inset-x-0 top-3 z-40 px-3 md:top-5 md:px-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="pointer-events-auto flex min-w-0 items-center gap-2 rounded-full border border-white/70 bg-white/78 px-2.5 py-2 shadow-[0_10px_28px_rgba(31,35,40,0.10)] backdrop-blur-xl">
            <Link href="/" className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-zinc-700 shadow-sm transition hover:scale-[1.02] hover:bg-zinc-50" aria-label="返回首页">
              <ArrowLeft className="size-5" />
            </Link>
            <div className="min-w-0">
              <div className="truncate text-[15px] font-black tracking-[-0.04em] text-zinc-800">知影项目</div>
            </div>
            <button className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-zinc-100/86 px-3 text-sm font-black text-zinc-700 transition hover:bg-white">
              画布 1 <ChevronDown className="size-3.5 text-white/45" />
            </button>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-600">
              <span className="size-2 rounded-full bg-emerald-400" /> 已保存
            </span>
          </div>

          <div className="pointer-events-auto flex w-fit items-center gap-2 rounded-full border border-white/70 bg-white/78 px-2.5 py-2 shadow-[0_10px_28px_rgba(31,35,40,0.10)] backdrop-blur-xl">
            <button className="inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm font-black text-zinc-700 transition hover:bg-zinc-100/90">
              <Sparkles className="size-4" /> 风格库
            </button>
            <span className="h-5 w-px bg-zinc-200" />
            <button className="inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm font-black text-zinc-700 transition hover:bg-zinc-100/90">
              <PanelRight className="size-4" /> 9:16
            </button>
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-violet-100 text-xs font-black text-violet-700">
              {mockAccountCredits}
            </span>
            <button className="h-9 rounded-full bg-zinc-950 px-5 text-sm font-black text-white transition hover:bg-zinc-800">
              开会员
            </button>
          </div>
        </div>
      </div>

      <section className="absolute inset-x-0 bottom-[18px] top-[124px] z-10 sm:top-[108px] md:top-[92px]">
        <button
          onClick={() => openMenu(selectedNodeId)}
            className="hidden"
            aria-label="添加节点"
            aria-expanded={menuOpen}
          >
            <Plus className="size-6" />
          </button>

          <div ref={canvasRootRef} className="absolute inset-0 z-0" data-canvas-root onClick={handleBackgroundClick} onDoubleClick={handleCanvasDoubleClick}>
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_54%_42%,rgba(255,255,255,0.42),transparent_34%),radial-gradient(circle_at_22%_28%,rgba(255,255,255,0.22),transparent_24%),radial-gradient(circle_at_78%_16%,rgba(255,255,255,0.16),transparent_20%)]" />
            <svg className="pointer-events-none absolute inset-0 size-full text-white/10" aria-hidden="true">
              <WorkflowEdgeLayer edges={visibleEdges} nodesById={nodeMap} selectedEdgeId={selectedEdgeId} selectedNodeId={selectedNodeId} onSelectEdge={selectEdge} />
            </svg>
            {connectionPreview ? (
              <svg className="pointer-events-none absolute inset-0 z-20 size-full overflow-visible" aria-hidden="true">
                {(() => {
                  const node = getWorkflowNode(workflow, connectionPreview.nodeId);
                  if (!node) {
                    return null;
                  }

                  const path = buildCurve(getPortPoint(node, connectionPreview.side), connectionPreview);
                  return (
                    <>
                      <path d={path} className="fill-none stroke-violet-500/80" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="8 7" />
                      <circle cx={connectionPreview.x} cy={connectionPreview.y} r="4" fill="rgba(124,58,237,0.95)" />
                    </>
                  );
                })()}
              </svg>
            ) : null}

          {visibleNodes.map((node) => (
            <WorkflowNodeCard
              key={node.id}
              node={node}
              selected={selectedNodeId === node.id}
              connectionDraft={connectionDraft}
              onSelect={() => selectNode(node.id)}
              onOpenAdd={() => openMenu(node.id)}
              onPortClick={(side) => handlePortClick(node.id, side)}
              onPortPointerDown={(side, event) => handlePortPointerDown(node.id, side, event)}
              onDragStart={(event) => startNodeDrag(node.id, event)}
              onOpenDirector={() => openDirectorDesk(node.id)}
            />
          ))}

          <div className="absolute left-4 top-[42%] z-20 flex -translate-y-1/2 flex-col items-center gap-1 rounded-[22px] border border-white/80 bg-white/82 p-2 text-zinc-500 shadow-[0_10px_24px_rgba(31,35,40,0.10)] backdrop-blur-xl">
            <button className="grid size-10 place-items-center rounded-full transition hover:bg-zinc-100 hover:text-zinc-950" onClick={() => setBanner("素材夹已打开（mock）。")} aria-label="素材夹"><Folder className="size-4" /></button>
            <button className="grid size-10 place-items-center rounded-full transition hover:bg-zinc-100 hover:text-zinc-950" onClick={() => setBanner(canvasHelp)} aria-label="帮助"><HelpCircle className="size-4" /></button>
          </div>

          <div className="absolute bottom-6 left-5 z-20 flex items-center gap-2 rounded-full border border-white/70 bg-white/82 px-3.5 py-2.5 text-sm text-zinc-500 shadow-[0_10px_24px_rgba(31,35,40,0.12)] backdrop-blur-xl">
            <button className="inline-flex h-9 items-center gap-2 rounded-full bg-white px-4 text-sm font-black text-zinc-800 shadow-sm ring-1 ring-zinc-200/80 transition hover:bg-zinc-50" onClick={() => openMenu(selectedNodeId)}>
              <Plus className="size-4" /> 添加节点
            </button>
            <button className="grid size-9 place-items-center rounded-full transition hover:bg-zinc-100 hover:text-zinc-950" onClick={clearWorkspaceSelection}>
              <RotateCcw className="size-4" />
            </button>
            <button className="grid size-9 place-items-center rounded-full transition hover:bg-zinc-100 hover:text-zinc-950" onClick={() => setWorkflowJsonOpen((current) => !current)}>
              <RefreshCw className="size-4" />
            </button>
            <button className="grid size-9 place-items-center rounded-full transition hover:bg-zinc-100 hover:text-zinc-950" onClick={() => setBanner(canvasHelp)}>
              <HelpCircle className="size-4" />
            </button>
          </div>

          <div className="absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-[16px] border border-white/70 bg-white/82 p-1.5 shadow-[0_10px_24px_rgba(31,35,40,0.12)] backdrop-blur-xl">
            <WorkflowToolButton active icon={<Plus className="size-5" />} onClick={() => openMenu(selectedNodeId)} />
            <WorkflowToolButton icon={<Link2 className="size-5" />} onClick={() => setBanner(canvasHelp)} />
            <WorkflowToolButton icon={<Library className="size-5" />} onClick={() => setBanner("左侧节点库已收起，当前以画布+Inspector 为主。")} />
            <WorkflowToolButton icon={<MoveRight className="size-5" />} onClick={() => setBanner("端口规则：左进右出，支持多入。")} />
            <WorkflowToolButton icon={<WandSparkles className="size-5" />} onClick={() => setBanner("M1 先跑通 workflow schema，再接执行层。")} />
            <WorkflowToolButton icon={<HelpCircle className="size-5" />} onClick={() => setBanner("快捷键：Esc 清空，Delete 删除选中。")} />
          </div>
        </div>

        {menuOpen ? (
          <WorkflowNodeMenu
            anchorLabel={menuAnchorNodeId ? getNodeTitle(workflow, menuAnchorNodeId) : null}
            position={menuPosition}
            onClose={() => setMenuOpen(false)}
            onPick={insertNode}
          />
        ) : null}

        <WorkflowInspectorDock
          workflow={workflow}
          selectedNode={selectedNode}
          selectedEdge={selectedEdge}
          selectedConnections={selectedConnections}
          workflowJson={workflowJson}
          workflowJsonOpen={workflowJsonOpen}
          inspectorTab={inspectorTab}
          onChangeTab={(tab) => setInspectorTab(tab)}
          onToggleJson={() => setWorkflowJsonOpen((current) => !current)}
          onCopyJson={copyWorkflowJson}
          onClearSelection={clearWorkspaceSelection}
          onDeleteSelection={deleteSelection}
          onReconnectSelectedEdge={toggleReconnectSelectedEdge}
          onGenerateCandidates={triggerMockGenerateCandidates}
          onQuickAccept={triggerMockQuickAccept}
          onOpenDirector={openDirectorDesk}
          getNodeTitle={(nodeId) => getNodeTitle(workflow, nodeId)}
          statusLine={statusLine}
        />

        <div className="absolute right-5 top-5 z-20 hidden w-[360px] rounded-[22px] border border-white/70 bg-white/88 px-4 py-3 text-sm font-medium text-zinc-500 shadow-[0_10px_24px_rgba(31,35,40,0.12)] backdrop-blur-xl xl:hidden">
          当前是桌面画布版；移动端后续会收敛成列表 + 底部抽屉。
        </div>
      </section>

      {directorDesk ? (
        <DirectorDeskHost
          nodeId={directorDesk.nodeId}
          ready={directorDesk.ready}
          captures={directorDesk.captures}
          context={buildDirectorDeskContext(workflow, directorDesk.nodeId)}
          onReady={() => setDirectorDesk((current) => (current ? { ...current, ready: true } : current))}
          onClose={closeDirectorDesk}
          onCaptures={(captures) => receiveDirectorDeskCaptures(directorDesk.nodeId, captures)}
          onPanoramaRemoved={() => setBanner("3D 导演台已移除同步场景图，画布节点仍保留输入连线。")}
        />
      ) : null}
    </main>
  );
}

function AddNodeMenu({ onPick }: { onPick: (label: string) => void }) {
  return (
    <div className="absolute left-[98px] top-[30%] z-40 w-[332px] overflow-hidden rounded-[22px] border border-white/10 bg-[#242426]/96 shadow-[0_24px_80px_rgba(0,0,0,0.46)] backdrop-blur-2xl">
      <div className="border-b border-white/8 px-4 py-3">
        <div className="text-sm font-black">添加节点</div>
        <p className="mt-1 text-xs text-white/42">复刻小云雀快捷新建，采用 Liblib 节点画布质感。</p>
      </div>
      <div className="max-h-[360px] space-y-1 overflow-auto p-2.5">
        {nodeMenu.map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.label} onClick={() => onPick(item.label)} className="group flex w-full cursor-pointer items-center gap-3 rounded-[16px] px-2.5 py-2 text-left transition duration-200 hover:bg-white/8">
              <span className="relative size-10 overflow-hidden rounded-[14px] bg-white/8">
                <img src={item.img} alt="" className="size-full object-cover opacity-55 transition duration-300 group-hover:scale-105 group-hover:opacity-75" />
                <span className="absolute inset-0 grid place-items-center bg-black/24"><Icon className="size-4 text-white" /></span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-black text-white">{item.label}</span>
                <span className="mt-0.5 block truncate text-xs text-white/46">{item.sub}</span>
              </span>
              <Plus className="size-3.5 text-white/28 transition group-hover:text-white" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CanvasNode({ title, meta, icon: Icon, selected, onClick, children, className, strong = false }: { title: string; meta: string; icon: ComponentType<{ className?: string }>; selected: boolean; onClick: () => void; children: ReactNode; className: string; strong?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`absolute z-10 rounded-[24px] border p-3.5 text-left shadow-[0_22px_58px_rgba(0,0,0,0.30)] backdrop-blur-xl transition duration-200 hover:-translate-y-1 ${className} ${
        selected
          ? strong
            ? "border-violet-300/70 bg-[#24212b]/96 ring-2 ring-violet-300/12"
            : "border-cyan-300/54 bg-[#202429]/96 ring-2 ring-cyan-300/10"
          : "border-white/11 bg-[#1d1e20]/94"
      }`}
    >
      <div className="mb-2.5 flex items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[14px] bg-white/8 text-white/74"><Icon className="size-4" /></span>
          <span className="min-w-0">
            <span className="block text-[17px] font-black tracking-[-0.05em] text-white">{title}</span>
            <span className="mt-1 block truncate text-xs font-semibold text-white/44">{meta}</span>
          </span>
        </div>
        <Plus className="mt-1 size-4 shrink-0 text-white/32" />
      </div>
      {children}
      <span className="absolute -left-2.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-[#111214] text-white/70">+</span>
      <span className="absolute -right-2.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-[#111214] text-white/70">+</span>
    </button>
  );
}

function NodeFooter({ left, right, warning = false, success = false }: { left: string; right: string; warning?: boolean; success?: boolean }) {
  return (
    <div className="mt-2.5 flex items-center justify-between gap-3 text-[11px] font-black">
      <span className="truncate text-white/70">{left}</span>
      <span className={warning ? "text-amber-300" : success ? "text-emerald-300" : "text-white/46"}>{right}</span>
    </div>
  );
}

function ParameterDock({ selected }: { selected: string }) {
  return (
    <aside className="absolute bottom-0 right-6 top-0 z-20 hidden w-[344px] overflow-hidden rounded-[24px] border border-white/10 bg-[#18191b]/96 shadow-[0_28px_86px_rgba(0,0,0,0.42)] backdrop-blur-2xl md:block">
      <div className="border-b border-white/8 p-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-black tracking-[-0.05em]">节点参数</h2>
            <p className="mt-1 text-xs text-white/46">当前选中：{selected}</p>
          </div>
          <Maximize2 className="size-4 text-white/46" />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-white/6 p-1">
          {tabs.map((tab, index) => (
            <span key={tab} className={`rounded-xl px-2 py-1.5 text-center text-[11px] font-black ${index === 0 ? "bg-white text-zinc-950" : "text-white/52"}`}>{tab}</span>
          ))}
        </div>
      </div>

      <div className="space-y-3.5 p-4">
        <Param label="模型" value="Seedance 2.0 Mini / Kling 1.6" />
        <Param label="参考" value="角色卡、场景卡、上一镜尾帧" />
        <Param label="输出" value="3 个候选 · 每个 5s" />
        <Param label="扣费" value="预估 18 credits" />

        <div className="rounded-[20px] border border-white/8 bg-white/[0.035] p-3">
          <div className="mb-3 flex items-center justify-between text-sm font-black">
            <span>参考资产</span>
            <span className="text-xs text-cyan-200">已固定 4 个</span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {["/_design-refs/xyq/cards/card-1.png", "/_design-refs/xyq/cards/card-2.png", "/_design-refs/xyq/cards/card-3.png", "/_design-refs/xyq/cards/card-4.png"].map((src) => (
              <img key={src} src={src} alt="" className="aspect-square rounded-[12px] object-cover" />
            ))}
          </div>
        </div>

        <div className="rounded-[20px] bg-[radial-gradient(circle_at_24%_18%,rgba(34,211,238,0.18),transparent_32%),linear-gradient(135deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02))] p-3.5">
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-2xl bg-cyan-300/18 text-cyan-100"><WandSparkles className="size-4" /></span>
            <div>
              <div className="text-[13px] font-black">一致性检查</div>
              <p className="mt-1 text-xs leading-5 text-white/54">生成后自动对比角色脸型、服装轮廓、雨夜光源和上镜尾帧方向。</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-white text-sm font-black text-zinc-950 transition hover:bg-zinc-100"><Sparkles className="size-4" />生成候选</button>
          <button className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/8 text-sm font-black text-white transition hover:bg-white/12"><CheckCircle2 className="size-4" />快速采用</button>
        </div>
      </div>
    </aside>
  );
}

function Param({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.065] px-3.5 py-2.5 text-sm">
      <span className="text-white/46">{label}</span>
      <span className="truncate font-black text-white/86">{value}</span>
    </div>
  );
}

function ToolButton({ icon, active = false }: { icon: ReactNode; active?: boolean }) {
  return <button className={`grid size-9 place-items-center rounded-lg transition duration-200 ${active ? "bg-white text-zinc-950" : "text-white/70 hover:bg-white/10 hover:text-white"}`}>{icon}</button>;
}

function WorkflowNodeMenu({
  anchorLabel,
  position,
  onClose,
  onPick,
}: {
  anchorLabel: string | null;
  position: WorkflowPoint | null;
  onClose: () => void;
  onPick: (kind: Exclude<WorkflowNodeKind, "start" | "end">) => void;
}) {
  const [query, setQuery] = useState("");
  const visibleTemplates = workflowNodeTemplates.filter((template) =>
    `${template.label} ${template.subtitle} ${template.menuHint}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div
      className="absolute z-50 w-[292px] overflow-hidden rounded-[18px] border border-zinc-200/70 bg-white/96 text-zinc-900 shadow-[0_18px_48px_rgba(31,35,40,0.16)] backdrop-blur-xl"
      data-menu
      style={position ? { left: position.x, top: position.y } : { left: 98, top: "30%" }}
    >
      <div className="border-b border-zinc-100 px-3 py-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-black">添加节点</div>
            <p className="mt-1 text-xs text-zinc-500">{anchorLabel ? `基于 ${anchorLabel} 插入` : "双击画布或点 + 添加"}</p>
          </div>
          <button className="grid size-8 place-items-center rounded-full bg-zinc-100 text-zinc-500 transition hover:bg-zinc-200" onClick={onClose}>
            <X className="size-4" />
          </button>
        </div>
        <input
          className="mt-3 h-9 w-full rounded-full border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-800 outline-none placeholder:text-zinc-400 focus:border-violet-300 focus:bg-white"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索节点 / 功能"
        />
      </div>

      <div className="max-h-[340px] space-y-1 overflow-auto p-2">
        {visibleTemplates.map((template) => {
          const Icon = getTemplateIcon(template.kind);
          return (
            <button
              key={template.kind}
              onClick={() => onPick(template.kind)}
              className="group flex w-full items-center gap-3 rounded-[14px] px-2.5 py-2 text-left transition duration-150 hover:bg-zinc-50"
            >
              <span className={`relative size-9 overflow-hidden rounded-[12px] ${getTemplateSwatch(template.kind)}`}>
                <span className="absolute inset-0 grid place-items-center bg-white/12">
                  <Icon className="size-4" />
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-black text-zinc-900">{template.label}</span>
                <span className="mt-0.5 block truncate text-xs text-zinc-500">{template.menuHint}</span>
              </span>
              <Plus className="size-3.5 text-zinc-300 transition group-hover:text-zinc-700" />
            </button>
          );
        })}
        {visibleTemplates.length === 0 ? (
          <div className="rounded-[14px] bg-zinc-50 px-3 py-4 text-center text-xs text-zinc-400">
            没找到节点。
          </div>
        ) : null}
      </div>
    </div>
  );
}

function WorkflowNodeCard({
  node,
  selected,
  connectionDraft,
  onSelect,
  onOpenAdd,
  onPortClick,
  onPortPointerDown,
  onDragStart,
  onOpenDirector,
}: {
  node: WorkflowNode;
  selected: boolean;
  connectionDraft: ConnectionDraft | null;
  onSelect: () => void;
  onOpenAdd: () => void;
  onPortClick: (side: WorkflowPortSide) => void;
  onPortPointerDown: (side: WorkflowPortSide, event: React.PointerEvent<HTMLButtonElement>) => void;
  onDragStart: (event: React.PointerEvent<HTMLElement>) => void;
  onOpenDirector: () => void;
}) {
  const template = getWorkflowNodeTemplate(node.kind as Exclude<WorkflowNodeKind, "start" | "end">);
  if (!template) return null;

  const meta = nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">];
  const busy = node.status === "generating";

  return (
    <article
      className={`absolute z-10 flex cursor-grab select-none flex-col overflow-visible rounded-[12px] border bg-white/94 p-1.5 text-left shadow-[0_8px_20px_rgba(31,35,40,0.10)] backdrop-blur-sm transition duration-150 hover:-translate-y-0.5 hover:shadow-[0_12px_26px_rgba(31,35,40,0.13)] active:cursor-grabbing ${selected ? meta.selected : meta.shell}`}
      style={{ left: node.box.x, top: node.box.y, width: node.box.width, height: node.box.height }}
      data-node-card
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onSelect}
      onPointerDown={onDragStart}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
        if (event.key.toLowerCase() === "o" && node.kind === "director") {
          event.preventDefault();
          onOpenDirector();
        }
      }}
    >
      <div className="mb-1 flex items-center justify-between gap-1.5 px-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={`grid size-4 shrink-0 place-items-center rounded-[5px] ${meta.port} text-white`}>
            <meta.icon className="size-2.5 text-white" />
          </span>
          <div className="truncate text-[11px] font-semibold leading-4 text-zinc-700">{node.title}</div>
        </div>
        <button
          className="grid size-5 shrink-0 place-items-center rounded-full text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
          onClick={(event) => {
            event.stopPropagation();
            onOpenAdd();
          }}
          aria-label={`给 ${node.title} 添加后续节点`}
        >
          <Plus className="size-3.5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden rounded-[9px] border border-zinc-100 bg-zinc-50">
        {renderMiniPreview(node, meta.preview)}
      </div>

      {node.kind === "director" ? (
        <button
          type="button"
          className="mt-1 h-5 rounded-[7px] bg-zinc-950 text-[9px] font-black text-white transition hover:bg-zinc-800"
          onClick={(event) => {
            event.stopPropagation();
            onOpenDirector();
          }}
        >
          进入导演台
        </button>
      ) : null}

      <div className="mt-1 flex items-center justify-between px-0.5 text-[9px] leading-3 text-zinc-400">
        <span>{busy ? "生成中" : getCompactNodeLabel(node.kind as Exclude<WorkflowNodeKind, "start" | "end">)}</span>
        <span>{connectionDraft?.nodeId === node.id ? "连线中" : node.metrics[0]?.value ?? ""}</span>
      </div>

      <PortButton
        side="input"
        active={connectionDraft?.nodeId === node.id && connectionDraft.side === "input"}
        onPointerDown={(event) => onPortPointerDown("input", event)}
        onClick={(event) => {
          event.stopPropagation();
          onPortClick("input");
        }}
      />
      <PortButton
        side="output"
        active={connectionDraft?.nodeId === node.id && connectionDraft.side === "output"}
        onPointerDown={(event) => onPortPointerDown("output", event)}
        onClick={(event) => {
          event.stopPropagation();
          onPortClick("output");
        }}
      />
    </article>
  );
}

function PortButton({
  side,
  active,
  onPointerDown,
  onClick,
}: {
  side: WorkflowPortSide;
  active: boolean;
  onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const isInput = side === "input";

  return (
    <button
      type="button"
      className={`absolute top-1/2 z-20 grid size-5 -translate-y-1/2 place-items-center rounded-full border transition duration-150 ${
        isInput ? "-left-2.5" : "-right-2.5"
      } ${
        active
          ? "border-violet-500 bg-violet-500 text-white shadow-[0_0_0_5px_rgba(124,58,237,0.14)]"
          : "border-zinc-200 bg-white text-zinc-400 shadow-sm hover:border-violet-300 hover:text-violet-600"
      }`}
      aria-label={isInput ? "连接输入口" : "连接输出口"}
      title={isInput ? "输入口" : "输出口"}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      <span className={`size-1.5 rounded-full ${active ? "bg-white" : "bg-zinc-400"}`} />
    </button>
  );
}

function WorkflowEdgeLayer({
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
      {edges.map((edge) => {
        const source = nodesById.get(edge.source.nodeId);
        const target = nodesById.get(edge.target.nodeId);
        if (!source || !target) return null;

        const sourcePoint = getPortPoint(source, "output");
        const targetPoint = getPortPoint(target, "input");
        const selected = selectedEdgeId === edge.id || selectedNodeId === edge.source.nodeId || selectedNodeId === edge.target.nodeId;
        const theme = edgeKindMeta[edge.kind];

        return (
          <g key={edge.id}>
            <path d={buildCurve(sourcePoint, targetPoint)} fill="none" stroke="transparent" strokeWidth={20} pointerEvents="stroke" onClick={() => onSelectEdge(edge.id)} />
            <path
              d={buildCurve(sourcePoint, targetPoint)}
              fill="none"
              stroke={selected ? "rgba(124,58,237,0.86)" : theme.stroke}
              strokeWidth={selected ? 2.6 : 1.2}
              strokeLinecap="round"
              strokeDasharray={selected ? "9 8" : "0"}
              opacity={selected ? 0.95 : 0.52}
            />
          </g>
        );
      })}
    </g>
  );
}

function WorkflowInspectorDock({
  workflow,
  selectedNode,
  selectedEdge,
  selectedConnections,
  workflowJson,
  workflowJsonOpen,
  inspectorTab,
  onChangeTab,
  onToggleJson,
  onCopyJson,
  onClearSelection,
  onDeleteSelection,
  onReconnectSelectedEdge,
  onGenerateCandidates,
  onQuickAccept,
  onOpenDirector,
  getNodeTitle,
  statusLine,
}: {
  workflow: WorkflowDocument;
  selectedNode?: WorkflowNode;
  selectedEdge?: WorkflowEdge;
  selectedConnections: { incoming: WorkflowEdge[]; outgoing: WorkflowEdge[] } | null;
  workflowJson: string;
  workflowJsonOpen: boolean;
  inspectorTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  onToggleJson: () => void;
  onCopyJson: () => void;
  onClearSelection: () => void;
  onDeleteSelection: () => boolean;
  onReconnectSelectedEdge: () => void;
  onGenerateCandidates: () => void;
  onQuickAccept: () => void;
  onOpenDirector: (nodeId: WorkflowNodeId) => void;
  getNodeTitle: (nodeId: WorkflowNodeId) => string;
  statusLine: string;
}) {
  const selectedLabel = selectedNode
    ? getCompactNodeLabel(selectedNode.kind as Exclude<WorkflowNodeKind, "start" | "end">)
    : selectedEdge
      ? `连线 · ${describeWorkflowEdgeKind(selectedEdge.kind)}`
      : "未选中任何节点";

  const referenceAssets = useMemo(() => collectInspectorAssets(workflow, selectedNode, selectedConnections), [workflow, selectedNode, selectedConnections]);

  if (!selectedNode && !selectedEdge) {
    return (
      <div className="absolute bottom-7 right-7 z-30 hidden items-center gap-3 rounded-full border border-white/80 bg-white/88 px-5 py-3 text-sm font-black text-zinc-800 shadow-[0_12px_34px_rgba(31,35,40,0.12)] backdrop-blur-xl xl:flex">
        确认角色和场景后，进入分镜脚本生成
        <MoveRight className="size-4" />
      </div>
    );
  }

  if (selectedEdge) {
    return (
      <aside className="absolute left-[31vw] right-5 top-[188px] z-30 hidden overflow-hidden rounded-[28px] border border-white/80 bg-white/94 text-zinc-900 shadow-[0_18px_50px_rgba(31,35,40,0.13)] backdrop-blur-2xl xl:block">
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
          <div>
            <div className="text-sm font-black">连线 · {describeWorkflowEdgeKind(selectedEdge.kind)}</div>
            <p className="mt-1 text-xs text-zinc-500">{selectedEdge.note}</p>
          </div>
          <button className="grid size-9 place-items-center rounded-full bg-zinc-100 text-zinc-500 transition hover:bg-zinc-200" onClick={onClearSelection}>
            <X className="size-4" />
          </button>
        </div>
        <div className="grid grid-cols-[1fr_1fr_auto_auto] gap-2 p-4 text-sm">
          <DrawerParam label="源节点" value={`${getNodeTitle(selectedEdge.source.nodeId)} · output`} />
          <DrawerParam label="目标节点" value={`${getNodeTitle(selectedEdge.target.nodeId)} · input`} />
          <button className="rounded-full bg-zinc-950 px-4 font-black text-white" onClick={onReconnectSelectedEdge}>重连</button>
          <button className="rounded-full border border-zinc-200 px-4 font-black text-zinc-700" onClick={onDeleteSelection}>删除</button>
        </div>
      </aside>
    );
  }

  if (!selectedNode) return null;

  const mainText = selectedNode.detail || selectedNode.summary || workflow.prompt;
  const thumbAssets = referenceAssets.length > 0 ? referenceAssets : collectInspectorAssets(workflow, selectedNode, selectedConnections);
  const directorReferenceCount = selectedNode.kind === "video" ? Number(selectedNode.config.directorReferenceCount ?? 0) : 0;

  return (
    <aside className="absolute left-[31vw] right-5 top-[188px] z-30 hidden overflow-hidden rounded-[28px] border border-white/80 bg-white/94 text-zinc-900 shadow-[0_18px_50px_rgba(31,35,40,0.13)] backdrop-blur-2xl xl:block">
      <div className="px-5 pt-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 gap-2 overflow-hidden">
            {thumbAssets.slice(0, 7).map((asset, index) => (
              <div key={`${asset.src}-${index}`} className="relative size-11 shrink-0 overflow-hidden rounded-[12px] border border-zinc-200 bg-zinc-100">
                <img src={asset.src} alt="" className="size-full object-cover" />
                {index > 0 ? <span className="absolute right-0.5 top-0.5 grid size-4 place-items-center rounded-full bg-black/45 text-[10px] text-white">×</span> : null}
              </div>
            ))}
          </div>
          <button className="grid size-8 shrink-0 place-items-center rounded-full bg-zinc-100 text-zinc-500 transition hover:bg-zinc-200" onClick={onClearSelection} aria-label="关闭参数抽屉">
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="max-h-[136px] overflow-auto px-5 py-4 text-[14px] leading-7 text-zinc-800">
        <p className="font-semibold">【{selectedNode.title}】</p>
        <p className="mt-1 whitespace-pre-line">{mainText}</p>
      </div>

      {selectedNode.kind === "director" ? (
        <DirectorNodeHandoff
          node={selectedNode}
          context={buildDirectorDeskContext(workflow, selectedNode.id)}
          onOpen={() => onOpenDirector(selectedNode.id)}
        />
      ) : null}

      {directorReferenceCount > 0 ? <VideoDirectorReferenceStrip node={selectedNode} /> : null}

      <div className="flex items-center gap-2 border-t border-zinc-100 px-5 py-3 text-sm text-zinc-700">
        <button className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-zinc-100" onClick={onToggleJson} title="展开 workflow JSON">
          <Plus className="size-5" />
        </button>
        <DrawerChip active>{selectedNode.kind === "video" ? "2.0 VIP" : "Seedance 2.0"}</DrawerChip>
        <DrawerChip>21:9（电影）</DrawerChip>
        <DrawerChip>{selectedNode.config.targetSeconds ? `${selectedNode.config.targetSeconds}s` : "14s"}</DrawerChip>
        <DrawerChip>720P</DrawerChip>
        <DrawerChip>美式复古好莱坞</DrawerChip>
        <DrawerChip>@</DrawerChip>
        <DrawerChip>全参考</DrawerChip>
        <DrawerChip>运镜</DrawerChip>
        <button className="grid size-9 place-items-center rounded-full hover:bg-zinc-100" onClick={onCopyJson} title="复制 workflow JSON">
          <Copy className="size-4" />
        </button>
        <button className="ml-auto inline-flex h-9 items-center gap-2 rounded-full bg-zinc-950 px-4 text-sm font-black text-white shadow-sm transition hover:bg-zinc-800" onClick={onGenerateCandidates}>
          <Sparkles className="size-4" /> {directorReferenceCount > 0 ? "带 3D 参考生成" : selectedNode.kind === "video" ? "生成" : "生成候选"}
        </button>
        <button className="grid size-10 shrink-0 place-items-center rounded-full bg-zinc-950 text-white transition hover:bg-zinc-800" onClick={onQuickAccept} aria-label="快速采用">
          <MoveRight className="size-4" />
        </button>
      </div>

      {workflowJsonOpen ? (
        <pre className="mx-5 mb-4 max-h-[160px] overflow-auto rounded-[16px] border border-zinc-200 bg-zinc-50 p-3 text-[10px] leading-5 text-zinc-600">
          {workflowJson}
        </pre>
      ) : null}

      <div className="sr-only" aria-live="polite">{inspectorTab} · {selectedLabel} · {statusLine}</div>
      <div className="hidden">
        {tabs.map((tab) => (
          <button key={tab} onClick={() => onChangeTab(tab)}>{tab}</button>
        ))}
      </div>
    </aside>
  );
}


function DirectorDeskHost({
  nodeId,
  ready,
  captures,
  context,
  onReady,
  onClose,
  onCaptures,
  onPanoramaRemoved,
}: {
  nodeId: WorkflowNodeId;
  ready: boolean;
  captures: DirectorDeskCapture[];
  context: DirectorDeskContext;
  onReady: () => void;
  onClose: () => void;
  onCaptures: (captures: DirectorDeskCapture[]) => void;
  onPanoramaRemoved: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const directorUrl = `/director-desk/index.html?theme=dark&instanceId=${encodeURIComponent(nodeId)}`;

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;

      if (event.data?.type === "storyai:director-desk-ready") {
        onReady();
        sendDirectorDeskContext(iframeRef.current, nodeId, context);
        return;
      }

      if (event.data?.type === "storyai:director-desk-close") {
        onClose();
        return;
      }

      if (event.data?.type === "storyai:director-desk-panorama-removed") {
        onPanoramaRemoved();
        return;
      }

      if (event.data?.type === "storyai:director-desk-captures-sent") {
        const rawCaptures = Array.isArray(event.data.payload?.captures) ? event.data.payload.captures : [];
        const nextCaptures = rawCaptures
          .map((capture: { dataUrl?: unknown; fileName?: unknown }, index: number) => ({
            dataUrl: typeof capture.dataUrl === "string" ? capture.dataUrl : "",
            fileName: typeof capture.fileName === "string" ? capture.fileName : `director-desk-capture-${index + 1}.png`,
          }))
          .filter((capture: DirectorDeskCapture) => capture.dataUrl.startsWith("data:image/"));

        onCaptures(nextCaptures);
      }
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [context, nodeId, onCaptures, onClose, onPanoramaRemoved, onReady]);

  function sendSession() {
    sendDirectorDeskContext(iframeRef.current, nodeId, context);
  }

  return (
    <section className="fixed inset-0 z-[80] bg-[#050505] text-white">
      <div className="absolute inset-x-0 top-0 z-10 flex h-14 items-center gap-3 border-b border-white/10 bg-black/72 px-4 backdrop-blur-xl">
        <button className="rounded-full bg-white px-4 py-2 text-sm font-black text-zinc-950" onClick={onClose}>
          返回画布
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-black">3D导演台 · 完整模式</div>
          <div className="text-xs text-white/44">LnYo-Cly/storyai-3d-director-desk · {ready ? "已连接" : "等待连接"}</div>
        </div>
        <div className="hidden items-center gap-2 text-xs text-white/54 md:flex">
          <span>{context.inputs.length} 个输入</span>
          <span className="h-4 w-px bg-white/14" />
          <span>{context.panorama ? "场景图已同步" : "无场景图"}</span>
          <span className="h-4 w-px bg-white/14" />
          <span>{captures.length} 张参考帧</span>
          <span className="h-4 w-px bg-white/14" />
          <span>输出到 {context.outputTargetTitle}</span>
        </div>
        <button className="rounded-full border border-white/16 px-4 py-2 text-sm font-black text-white hover:bg-white/10" onClick={sendSession}>
          重连会话
        </button>
      </div>
      <iframe
        ref={iframeRef}
        title="3D导演台"
        src={directorUrl}
        className="size-full border-0 pt-14"
        allow="fullscreen"
      />
    </section>
  );
}

function sendDirectorDeskContext(iframe: HTMLIFrameElement | null, nodeId: WorkflowNodeId, context: DirectorDeskContext) {
  const target = iframe?.contentWindow;
  if (!target) return;

  target.postMessage(
    {
      type: "storyai:director-desk-session",
      payload: {
        instanceId: nodeId,
        theme: "dark",
        prompt: context.prompt,
        inputs: context.inputs.map((input) => ({
          id: input.id,
          kind: input.kind,
          title: input.title,
          summary: input.summary,
          assets: input.assets,
        })),
      },
    },
    window.location.origin
  );

  if (context.panorama) {
    target.postMessage({ type: "storyai:director-desk-panorama", payload: context.panorama }, window.location.origin);
  }
}

function DirectorNodeHandoff({
  node,
  context,
  onOpen,
}: {
  node: WorkflowNode;
  context: DirectorDeskContext;
  onOpen: () => void;
}) {
  const captureCount = Number(node.config.captureCount ?? 0);

  return (
    <div className="mx-5 mb-4 rounded-[20px] border border-zinc-100 bg-zinc-50 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-black text-zinc-950">导演台接入</div>
          <p className="mt-1 text-xs leading-5 text-zinc-500">
            {context.inputs.length} 个上游资产 · {context.panorama ? "场景图可同步" : "缺场景图"} · 输出到 {context.outputTargetTitle}
          </p>
        </div>
        <button className="h-8 rounded-full bg-zinc-950 px-3 text-xs font-black text-white hover:bg-zinc-800" onClick={onOpen}>
          进入
        </button>
      </div>
      <div className="mt-3 flex gap-2 overflow-hidden">
        {context.inputs
          .flatMap((input) => input.assets.slice(0, 2))
          .slice(0, 6)
          .map((src, index) => (
            <img key={`${src}-${index}`} src={src} alt="" className="size-10 shrink-0 rounded-xl border border-white object-cover shadow-sm" />
          ))}
        {captureCount > 0 ? (
          <span className="grid h-10 min-w-10 place-items-center rounded-xl bg-emerald-100 px-2 text-xs font-black text-emerald-700">
            {captureCount} 帧
          </span>
        ) : null}
      </div>
    </div>
  );
}

function VideoDirectorReferenceStrip({ node }: { node: WorkflowNode }) {
  const files = Array.isArray(node.config.directorReferenceFrames) ? node.config.directorReferenceFrames : [];
  const source = typeof node.config.directorReferenceSource === "string" ? node.config.directorReferenceSource : "3D导演台";

  return (
    <div className="mx-5 mb-4 rounded-[20px] border border-violet-100 bg-violet-50/70 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-black text-violet-950">3D 参考帧</div>
          <p className="mt-1 text-xs leading-5 text-violet-700">
            来自 {source} · {files.length} 张 · 将作为视频生成参考输入
          </p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-black text-violet-700">已接入</span>
      </div>
      <div className="mt-3 flex gap-2 overflow-hidden">
        {node.preview.assets?.slice(0, 6).map((src, index) => (
          <img key={`${src}-${index}`} src={src} alt="" className="size-10 shrink-0 rounded-xl border border-white object-cover shadow-sm" />
        ))}
      </div>
    </div>
  );
}

function DrawerParam({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-zinc-50 px-3 py-2">
      <div className="text-[11px] text-zinc-400">{label}</div>
      <div className="mt-0.5 truncate text-sm font-black text-zinc-800">{value}</div>
    </div>
  );
}

function DrawerChip({ children, active = false }: { children: ReactNode; active?: boolean }) {
  return (
    <span className={`inline-flex h-9 shrink-0 items-center rounded-full px-3 text-xs font-semibold ${active ? "bg-zinc-100 text-zinc-900" : "text-zinc-600 hover:bg-zinc-100"}`}>
      {children}
    </span>
  );
}

function collectInspectorAssets(
  workflow: WorkflowDocument,
  selectedNode?: WorkflowNode,
  selectedConnections?: { incoming: WorkflowEdge[]; outgoing: WorkflowEdge[] } | null
) {
  const assets: InspectorAsset[] = [];
  const seen = new Set<string>();

  const pushAsset = (src?: string, title?: string, meta?: string) => {
    if (!src || seen.has(src)) {
      return;
    }

    seen.add(src);
    assets.push({
      src,
      title: title ?? "参考资产",
      meta: meta ?? "",
    });
  };

  pushAsset(selectedNode?.preview.assets?.[0], selectedNode?.title, selectedNode?.subtitle);

  selectedConnections?.incoming.forEach((edge) => {
    const sourceNode = getWorkflowNode(workflow, edge.source.nodeId);
    pushAsset(sourceNode?.preview.assets?.[0], sourceNode?.title, sourceNode?.subtitle);
  });

  selectedConnections?.outgoing.forEach((edge) => {
    const targetNode = getWorkflowNode(workflow, edge.target.nodeId);
    pushAsset(targetNode?.preview.assets?.[0], targetNode?.title, targetNode?.subtitle);
  });

  const fallbackAssets: InspectorAsset[] = [
    { src: "/_design-refs/xyq/cards/card-1.png", title: "角色参考", meta: "三视图" },
    { src: "/_design-refs/xyq/cards/card-2.png", title: "视频候选", meta: "Seedance" },
    { src: "/_design-refs/xyq/cards/card-3.png", title: "服装细节", meta: "参考图" },
    { src: "/_design-refs/xyq/cards/card-4.png", title: "场景空间", meta: "天台" },
  ];

  fallbackAssets.forEach((asset) => pushAsset(asset.src, asset.title, asset.meta));

  return assets.slice(0, 4);
}

function WorkflowToolButton({ icon, active = false, onClick }: { icon: ReactNode; active?: boolean; onClick: () => void }) {
  return <button className={`grid size-9 place-items-center rounded-xl transition duration-150 ${active ? "bg-white text-zinc-950 shadow-sm ring-1 ring-zinc-200" : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950"}`} onClick={onClick}>{icon}</button>;
}

function InfoPill({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-[18px] bg-white/[0.06] px-3 py-2">
      <div className="text-[11px] text-white/42">{label}</div>
      <div className="mt-0.5 text-sm font-black tracking-[-0.03em] text-white">{value}</div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[18px] bg-white/[0.06] px-3 py-2.5">
      <span className="text-xs text-white/44">{label}</span>
      <span className="truncate text-sm font-black text-white">{value}</span>
    </div>
  );
}

function getDefaultSelectedNodeId(workflow: WorkflowDocument) {
  return workflow.nodes.find((node) => node.kind === "scene")?.id ?? workflow.nodes.find((node) => node.kind === "script")?.id ?? workflow.nodes.find((node) => isRenderableNode(node))?.id ?? null;
}

function findFallbackSelectedNodeId(workflow: WorkflowDocument, removedNodeId: WorkflowNodeId) {
  return workflow.nodes.find((node) => node.id !== removedNodeId && isRenderableNode(node))?.id ?? null;
}

function getNodeTitle(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  return getWorkflowNode(workflow, nodeId)?.title ?? nodeId;
}

function getNodeDisplayLabel(kind: Exclude<WorkflowNodeKind, "start" | "end">) {
  return nodeKindMeta[kind].label;
}

function buildDirectorDeskContext(workflow: WorkflowDocument, nodeId: WorkflowNodeId): DirectorDeskContext {
  const edges = getWorkflowNodeEdges(workflow, nodeId);
  const inputs = edges.incoming
    .map((edge) => getWorkflowNode(workflow, edge.source.nodeId))
    .filter((node): node is WorkflowNode => Boolean(node))
    .map((node) => ({
      id: node.id,
      kind: node.kind,
      title: node.title,
      summary: node.summary,
      assets: node.preview.assets ?? [],
    }));
  const sceneEdge = edges.incoming.find((edge) => getWorkflowNode(workflow, edge.source.nodeId)?.kind === "scene");
  const sceneNode = sceneEdge ? getWorkflowNode(workflow, sceneEdge.source.nodeId) : undefined;
  const sceneAsset = sceneNode?.preview.assets?.[0];

  return {
    prompt: workflow.prompt,
    inputs,
    panorama: sceneEdge && sceneNode && sceneAsset
      ? {
          edgeId: sceneEdge.id,
          sourceNodeId: sceneNode.id,
          imageUrl: sceneAsset,
          fileName: `${sceneNode.title}.png`,
        }
      : undefined,
    outputTargetTitle: getDirectorOutputTargetTitle(workflow, nodeId),
  };
}

function getDirectorOutputTargetTitle(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  const targetNode = getWorkflowNodeEdges(workflow, nodeId).outgoing
    .map((edge) => getWorkflowNode(workflow, edge.target.nodeId))
    .find(Boolean);

  return targetNode?.title ?? "下游分镜";
}

function getDownstreamVideoNodeIds(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  const result: WorkflowNodeId[] = [];
  const seen = new Set<WorkflowNodeId>([nodeId]);
  const queue = getWorkflowNodeEdges(workflow, nodeId).outgoing.map((edge) => edge.target.nodeId);

  while (queue.length > 0) {
    const currentNodeId = queue.shift();
    if (!currentNodeId || seen.has(currentNodeId)) continue;

    seen.add(currentNodeId);
    const node = getWorkflowNode(workflow, currentNodeId);
    if (!node) continue;

    if (node.kind === "video") {
      result.push(node.id);
      continue;
    }

    queue.push(...getWorkflowNodeEdges(workflow, currentNodeId).outgoing.map((edge) => edge.target.nodeId));
  }

  return result;
}

function getCompactNodeLabel(kind: Exclude<WorkflowNodeKind, "start" | "end">) {
  switch (kind) {
    case "character":
      return "角色";
    case "scene":
      return "场景";
    case "shot":
      return "分镜";
    case "image":
      return "图片";
    case "director":
      return "3D";
    case "video":
      return "视频";
    case "script":
      return "脚本";
  }
}

function getTemplateIcon(kind: Exclude<WorkflowNodeKind, "start" | "end">) {
  return nodeKindMeta[kind].icon;
}

function getTemplateSwatch(kind: Exclude<WorkflowNodeKind, "start" | "end">) {
  switch (kind) {
    case "character":
      return "bg-[radial-gradient(circle_at_32%_22%,rgba(255,255,255,0.95),transparent_22%),linear-gradient(135deg,#0f172a,#0891b2)] text-cyan-100";
    case "scene":
      return "bg-[radial-gradient(circle_at_36%_24%,rgba(255,255,255,0.95),transparent_22%),linear-gradient(135deg,#052e16,#10b981)] text-emerald-100";
    case "shot":
      return "bg-[radial-gradient(circle_at_36%_24%,rgba(255,255,255,0.95),transparent_22%),linear-gradient(135deg,#312e81,#8b5cf6)] text-violet-100";
    case "image":
      return "bg-[radial-gradient(circle_at_36%_24%,rgba(255,255,255,0.95),transparent_22%),linear-gradient(135deg,#78350f,#f59e0b)] text-amber-100";
    case "director":
      return "bg-[radial-gradient(circle_at_38%_24%,rgba(255,255,255,0.9),transparent_18%),linear-gradient(135deg,#020617,#334155)] text-slate-100";
    case "video":
      return "bg-[radial-gradient(circle_at_36%_24%,rgba(255,255,255,0.95),transparent_22%),linear-gradient(135deg,#701a75,#d946ef)] text-fuchsia-100";
    case "script":
      return "bg-[radial-gradient(circle_at_36%_24%,rgba(255,255,255,0.95),transparent_22%),linear-gradient(135deg,#0f172a,#94a3b8)] text-slate-100";
    default:
      return "bg-white/10 text-white";
  }
}

function getStatusChipClass(status: WorkflowNode["status"]) {
  switch (status) {
    case "success":
      return "bg-emerald-300/16 text-emerald-100 border border-emerald-300/20";
    case "generating":
      return "bg-amber-300/16 text-amber-100 border border-amber-300/20";
    case "active":
      return "bg-cyan-300/16 text-cyan-100 border border-cyan-300/20";
    case "error":
      return "bg-rose-300/16 text-rose-100 border border-rose-300/20";
    default:
      return "bg-white/8 text-white/72 border border-white/10";
  }
}

function isWorkflowTemplateKind(kind: WorkflowNodeKind): kind is Exclude<WorkflowNodeKind, "start" | "end"> {
  return kind !== "start" && kind !== "end";
}

function isRenderableNode(node: WorkflowNode) {
  return node.visible !== false && node.kind !== "start" && node.kind !== "end";
}

function isInteractiveElement(target: EventTarget) {
  return target instanceof HTMLElement && Boolean(target.closest("button,a,input,textarea,select,[data-menu]"));
}

function isBlankCanvasEvent(event: React.MouseEvent<HTMLElement>) {
  const target = event.target;
  return target instanceof HTMLElement && !target.closest("[data-node-card],[data-menu],button,a,input,textarea,select");
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

function moveWorkflowNode(workflow: WorkflowDocument, nodeId: WorkflowNodeId, position: WorkflowPoint): WorkflowDocument {
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: workflow.nodes.map((node) =>
      node.id === nodeId
        ? {
            ...node,
            box: {
              ...node.box,
              x: position.x,
              y: position.y,
            },
          }
        : node
    ),
  };
}

function getSpawnPosition(
  kind: Exclude<WorkflowNodeKind, "start" | "end">,
  anchorNode: WorkflowNode | undefined,
  workflow: WorkflowDocument,
  origin?: WorkflowPoint | null
): WorkflowPoint {
  const template = getWorkflowNodeTemplate(kind);
  const fallback: Record<Exclude<WorkflowNodeKind, "start" | "end">, WorkflowPoint> = {
    character: { x: 168, y: 184 },
    scene: { x: 448, y: 128 },
    image: { x: 448, y: 440 },
    director: { x: 704, y: 408 },
    script: { x: 736, y: 272 },
    shot: { x: 1044, y: 360 },
    video: { x: 1262, y: 156 },
  };

  if (!anchorNode) {
    if (origin && template) {
      return {
        x: clamp(Math.round(origin.x + 24), 16, 1500 - template.box.width),
        y: clamp(Math.round(origin.y + 24), 16, 860 - template.box.height),
      };
    }

    return fallback[kind];
  }

  if (!template) {
    return fallback[kind];
  }

  const offsetX = anchorNode.box.x + anchorNode.box.width + 120;
  const offsetY = anchorNode.box.y + 24;
  return {
    x: Math.max(80, Math.min(offsetX, 1440 - template.box.width - 80)),
    y: Math.max(72, Math.min(offsetY, 860 - template.box.height)),
  };
}

function getPortPoint(node: WorkflowNode, side: WorkflowPortSide): WorkflowPoint {
  return {
    x: side === "output" ? node.box.x + node.box.width : node.box.x,
    y: node.box.y + node.box.height / 2,
  };
}

function buildCurve(source: WorkflowPoint, target: WorkflowPoint) {
  const distance = Math.max(110, Math.abs(target.x - source.x) * 0.48);
  const direction = target.x >= source.x ? 1 : -1;
  const curve = Math.min(distance, 240);
  return `M ${source.x} ${source.y} C ${source.x + curve * direction} ${source.y}, ${target.x - curve * direction} ${target.y}, ${target.x} ${target.y}`;
}

function renderMiniPreview(node: WorkflowNode, previewTone: string) {
  const assets = node.preview.assets ?? [];
  const primaryAsset = assets[0];

  if (node.preview.kind === "image-grid") {
    return (
      <div className="grid size-full grid-cols-3 gap-1 bg-white p-1">
        {assets.slice(0, 3).map((src) => (
          <img key={src} src={src} alt="" className="size-full min-w-0 rounded-[7px] object-cover" />
        ))}
      </div>
    );
  }

  if (node.preview.kind === "image" || node.preview.kind === "stack") {
    return primaryAsset ? (
      <img src={primaryAsset} alt="" className="size-full object-cover" />
    ) : (
      <div className={`grid size-full place-items-center bg-gradient-to-br ${previewTone} text-[10px] font-semibold text-zinc-400`}>
        上传参考
      </div>
    );
  }

  if (node.preview.kind === "video") {
    return (
      <div className="relative size-full overflow-hidden">
        <img src={primaryAsset ?? ""} alt="" className="size-full object-cover" />
        <span className="absolute inset-0 grid place-items-center bg-black/12 text-white">
          <Film className="size-5 drop-shadow" />
        </span>
      </div>
    );
  }

  return (
    <div className={`flex size-full flex-col justify-between bg-gradient-to-br ${previewTone} p-2`}>
      <p className="line-clamp-3 text-[10px] leading-4 text-zinc-600">{node.preview.text ?? node.summary}</p>
      <span className="text-[9px] font-black uppercase tracking-[0.14em] text-zinc-400">{node.preview.caption}</span>
    </div>
  );
}

function renderPreview(node: WorkflowNode, previewTone: string) {
  switch (node.preview.kind) {
    case "image-grid":
      return (
        <div className={`grid h-full grid-cols-3 gap-1 rounded-[18px] bg-gradient-to-br ${previewTone} p-1.5`}>
          {node.preview.assets?.slice(0, 3).map((src, index) => (
            <img key={src} src={src} alt="" className={`h-full w-full rounded-[12px] object-cover ${index === 1 ? "object-[45%_50%]" : ""}`} />
          ))}
        </div>
      );
    case "image":
      return (
        <div className={`flex h-full flex-col overflow-hidden rounded-[18px] border border-white/8 bg-gradient-to-br ${previewTone}`}>
          <img src={node.preview.assets?.[0] ?? ""} alt="" className="h-[128px] w-full object-cover opacity-80 saturate-125" />
          <div className="flex-1 p-2.5 text-xs text-white/72">
            <div className="font-black text-white">{node.preview.caption}</div>
            <div className="mt-1 leading-5">场景卡用于锁定空间方向与主光源。</div>
          </div>
        </div>
      );
    case "text":
      return (
        <div className={`flex h-full flex-col justify-between rounded-[18px] border border-white/8 bg-gradient-to-br ${previewTone} p-2.5`}>
          <div className="rounded-[14px] bg-black/24 p-2.5 text-[13px] leading-5 text-white/76">{node.preview.text}</div>
          <div className="mt-2 text-[10px] font-black uppercase tracking-[0.18em] text-white/42">{node.preview.caption}</div>
        </div>
      );
    case "video":
      return (
        <div className={`grid h-full grid-cols-[1.1fr_0.9fr] gap-1.5 rounded-[18px] bg-gradient-to-br ${previewTone} p-1.5`}>
          <div className="relative overflow-hidden rounded-[14px] bg-black/30">
            <img src={node.preview.assets?.[0] ?? ""} alt="" className="size-full object-cover opacity-80" />
            <div className="absolute inset-0 grid place-items-center bg-black/20 text-white/84">
              <Film className="size-8" />
            </div>
          </div>
          <div className="grid gap-1.5">
            <img src={node.preview.assets?.[1] ?? node.preview.assets?.[0] ?? ""} alt="" className="h-full min-h-0 rounded-[14px] object-cover opacity-90" />
            <div className="rounded-[14px] bg-white/10 p-1.5 text-[10px] font-black text-white/86">
              {node.preview.caption}
              <div className="mt-1.5 grid grid-cols-2 gap-1">
                {node.preview.scores?.map((score) => (
                  <span key={score.label} className="rounded-full bg-white/10 px-1.5 py-0.5 text-center text-[9px]">
                    {score.label} {score.value}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    case "stack":
      return (
        <div className={`flex h-full items-center justify-center rounded-[18px] border border-dashed border-white/14 bg-gradient-to-br ${previewTone} p-2.5`}>
          <div className="text-center">
            <Upload className="mx-auto size-8 text-white/30" />
            <div className="mt-2.5 text-[13px] font-black text-white/72">{node.preview.caption}</div>
            <div className="mt-1 text-xs leading-5 text-white/40">拖入参考图或上传</div>
          </div>
        </div>
      );
    default:
      return null;
  }
}


