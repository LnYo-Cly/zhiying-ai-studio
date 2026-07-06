"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Boxes,
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  Copy,
  Film,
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
import { type ComponentType, type ReactNode, useEffect, useMemo, useState } from "react";

import {
  addWorkflowNode,
  connectWorkflowNodes,
  createSeedWorkflow,
  describeWorkflowEdgeKind,
  getWorkflowEdge,
  getWorkflowNode,
  getWorkflowNodeEdges,
  getWorkflowNodeTemplate,
  getWorkflowSummary,
  getWorkflowVisibleEdges,
  getWorkflowVisibleNodes,
  removeWorkflowEdge,
  removeWorkflowNode,
  serializeWorkflow,
  workflowNodeTemplates,
  type WorkflowAction,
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
  { label: "图片节点", sub: "图生图、三视图、风格参考", icon: ImageIcon, img: "/_design-refs/liblib/image-node.png" },
  { label: "视频生成", sub: "Seedance / Kling 候选", icon: Film, img: "/_design-refs/xyq/cards/card-2.png" },
  { label: "音频", sub: "对白、环境声、BGM", icon: Music, img: "/_design-refs/xyq/short-drama-agent-list.png" },
  { label: "文本", sub: "提示词、旁白、备注", icon: Type, img: "/_design-refs/xyq/home-1440.png" },
];

const tabs = ["生成参数", "参考资产", "快选结果"];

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

const canvasHelp = "先点输出口，再点输入口；也可以反过来。";
const defaultPrompt = "雨夜天台短剧，角色在护栏边回头，镜头缓慢推进。";

const nodeKindMeta = {
  character: { label: "角色卡", icon: UserRound, port: "bg-cyan-300", badge: "border-cyan-300/20 bg-cyan-300/10 text-cyan-100", shell: "border-cyan-300/25 bg-[#14181d]", selected: "border-cyan-300/70 ring-2 ring-cyan-300/12", preview: "from-cyan-400/18 to-transparent" },
  scene: { label: "场景卡", icon: Boxes, port: "bg-emerald-300", badge: "border-emerald-300/20 bg-emerald-300/10 text-emerald-100", shell: "border-emerald-300/25 bg-[#14181d]", selected: "border-emerald-300/70 ring-2 ring-emerald-300/12", preview: "from-emerald-400/18 to-transparent" },
  shot: { label: "分镜脚本", icon: Clapperboard, port: "bg-violet-300", badge: "border-violet-300/20 bg-violet-300/10 text-violet-100", shell: "border-violet-300/25 bg-[#14181d]", selected: "border-violet-300/70 ring-2 ring-violet-300/12", preview: "from-violet-400/18 to-transparent" },
  image: { label: "图片节点", icon: ImageIcon, port: "bg-amber-300", badge: "border-amber-300/20 bg-amber-300/10 text-amber-100", shell: "border-amber-300/25 bg-[#14181d]", selected: "border-amber-300/70 ring-2 ring-amber-300/12", preview: "from-amber-400/18 to-transparent" },
  video: { label: "视频生成", icon: Film, port: "bg-fuchsia-300", badge: "border-fuchsia-300/20 bg-fuchsia-300/10 text-fuchsia-100", shell: "border-fuchsia-300/25 bg-[#14181d]", selected: "border-fuchsia-300/70 ring-2 ring-fuchsia-300/12", preview: "from-fuchsia-400/18 to-transparent" },
  script: { label: "脚本汇聚", icon: Type, port: "bg-slate-200", badge: "border-slate-200/20 bg-slate-200/10 text-slate-100", shell: "border-slate-200/25 bg-[#14181d]", selected: "border-slate-200/70 ring-2 ring-slate-200/12", preview: "from-slate-300/18 to-transparent" },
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
  reference: { stroke: "rgba(103,232,249,0.90)", badge: "border-cyan-300/20 bg-cyan-300/10 text-cyan-100" },
  continuity: { stroke: "rgba(74,222,128,0.90)", badge: "border-emerald-300/20 bg-emerald-300/10 text-emerald-100" },
  compose: { stroke: "rgba(196,181,253,0.92)", badge: "border-violet-300/20 bg-violet-300/10 text-violet-100" },
  result: { stroke: "rgba(251,191,36,0.90)", badge: "border-amber-300/20 bg-amber-300/10 text-amber-100" },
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
  const [workflowJsonOpen, setWorkflowJsonOpen] = useState(false);
  const [banner, setBanner] = useState(canvasHelp);

  useEffect(() => {
    setWorkflow(seedWorkflow);
    setSelectedNodeId(getDefaultSelectedNodeId(seedWorkflow));
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setMenuOpen(false);
    setMenuAnchorNodeId(null);
    setMenuPosition(null);
    setDragDraft(null);
    setWorkflowJsonOpen(false);
    setBanner(canvasHelp);
  }, [seedWorkflow]);

  const visibleNodes = getWorkflowVisibleNodes(workflow);
  const visibleEdges = getWorkflowVisibleEdges(workflow);
  const summary = getWorkflowSummary(workflow);
  const workflowJson = serializeWorkflow(workflow);
  const selectedNode = selectedNodeId ? getWorkflowNode(workflow, selectedNodeId) : undefined;
  const selectedEdge = selectedEdgeId ? getWorkflowEdge(workflow, selectedEdgeId) : undefined;
  const selectedTemplate = selectedNode && isWorkflowTemplateKind(selectedNode.kind) ? getWorkflowNodeTemplate(selectedNode.kind) : undefined;
  const selectedConnections = selectedNode ? getWorkflowNodeEdges(workflow, selectedNode.id) : null;
  const nodeMap = new Map(visibleNodes.map((node) => [node.id, node] as const));
  const statusLine = connectionDraft
    ? `${connectionDraft.side === "output" ? "输出" : "输入"} · ${getNodeTitle(workflow, connectionDraft.nodeId)}${connectionDraft.replaceEdgeId ? " · 重连" : ""}`
    : banner;

  function clearWorkspaceSelection() {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConnectionDraft(null);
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

  function selectEdge(edgeId: WorkflowEdgeId) {
    setSelectedEdgeId(edgeId);
    setSelectedNodeId(null);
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

  function performNodeAction(nodeId: WorkflowNodeId, action: WorkflowAction) {
    const node = getWorkflowNode(workflow, nodeId);
    if (!node) return;

    switch (action.id) {
      case "duplicate":
        duplicateNode(nodeId);
        return;
      case "generate":
        updateNodeStatus(nodeId, "generating", `已提交 ${node.title} 到本地 mock 生成。`);
        return;
      case "accept":
        updateNodeStatus(nodeId, "success", `已采用 ${node.title}。`);
        return;
      case "reroll":
        updateNodeStatus(nodeId, "generating", `已为 ${node.title} 重抽候选。`);
        return;
      case "lock":
        updateNodeStatus(nodeId, "success", `已锁定 ${node.title}。`);
        return;
      case "light":
        updateNodeStatus(nodeId, "active", `已调整 ${node.title} 的光线。`);
        return;
      case "reference":
        updateNodeStatus(nodeId, "success", `已把 ${node.title} 设为参考。`);
        return;
      case "hd":
        updateNodeStatus(nodeId, "success", `已进入 ${node.title} 高清流程。`);
        return;
      case "compose":
        updateNodeStatus(nodeId, "active", `已生成 ${node.title} 的脚本上下文。`);
        return;
      case "writeback":
        updateNodeStatus(nodeId, "success", `已将 ${node.title} 回写给分镜。`);
        return;
      case "inject":
        updateNodeStatus(nodeId, "active", `已把 ${node.title} 注入下游节点。`);
        return;
      default:
        setBanner(`已触发 ${action.label}。`);
    }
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
    setSelectedEdgeId(null);
    setSelectedNodeId(selectedEdge.source.nodeId);
    setBanner(`正在重连 ${selectedEdge.label}。请点新的输入口。`);
  }

  function handlePortClick(nodeId: WorkflowNodeId, side: WorkflowPortSide) {
    if (!connectionDraft) {
      setConnectionDraft({ nodeId, side });
      setSelectedNodeId(nodeId);
      setSelectedEdgeId(null);
      setBanner(side === "output" ? "已选输出口，请再点一个输入口。" : "已选输入口，请再点一个输出口。");
      return;
    }

    if (connectionDraft.nodeId === nodeId && connectionDraft.side === side) {
      setConnectionDraft(null);
      setBanner("已取消连线。");
      return;
    }

    if (connectionDraft.side === side) {
      setConnectionDraft({ nodeId, side, replaceEdgeId: connectionDraft.replaceEdgeId });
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
    setSelectedNodeId(target.nodeId);
    setSelectedEdgeId(null);
    setBanner(result.edgeId ? `已连接 ${getNodeTitle(result.workflow, source.nodeId)} → ${getNodeTitle(result.workflow, target.nodeId)}。` : "连接失败，请重试。");
  }

  async function copyWorkflowJson() {
    await navigator.clipboard.writeText(workflowJson);
    setBanner("已复制 workflow JSON。");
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

  return (
    <main className="relative h-screen overflow-hidden bg-[#0a0b0c] text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_53%_42%,rgba(58,58,64,0.20),transparent_32%),linear-gradient(rgba(255,255,255,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.045)_1px,transparent_1px),radial-gradient(circle,rgba(255,255,255,0.16)_1px,transparent_1.6px)] bg-[size:auto,32px_32px,32px_32px,32px_32px]" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.08),rgba(0,0,0,0.38))]" />

      <header className="absolute left-3 right-3 top-3 z-40 flex flex-col gap-3 rounded-[18px] border border-white/10 bg-[#1c1d20]/92 px-3 py-3 shadow-[0_18px_44px_rgba(0,0,0,0.34)] backdrop-blur-xl md:left-5 md:right-5 md:top-5 md:flex-row md:items-center md:justify-between md:gap-0 md:px-3 md:py-2">
        <div className="flex min-w-0 items-start gap-2 md:items-center">
          <Link href="/" className="grid size-10 place-items-center rounded-full bg-white text-zinc-950 transition hover:scale-105" aria-label="返回首页">
            <ArrowLeft className="size-5" />
          </Link>
          <div className="h-7 border-l border-white/10" />
          <div className="min-w-0">
            <div className="text-sm font-black tracking-[-0.04em] md:text-base">知影项目</div>
            <div className="hidden max-w-[220px] truncate text-xs text-white/44 sm:block md:max-w-none">{cleanPrompt}</div>
          </div>
          <button className="inline-flex h-8 items-center gap-1 rounded-xl bg-white/10 px-2.5 text-sm font-black text-white transition hover:bg-white/14 md:h-9 md:px-3">
            画布 1 <ChevronDown className="size-3.5 text-white/50" />
          </button>
          <span className="ml-1 inline-flex items-center gap-1 text-xs font-bold text-emerald-300">
            <span className="size-2 rounded-full bg-emerald-400" /> 已保存
          </span>
        </div>

        <div className="flex items-center gap-2 text-sm font-black md:justify-end">
          <button className="hidden h-10 items-center gap-2 rounded-xl px-3 transition hover:bg-white/10 sm:inline-flex">
            <Sparkles className="size-4" /> 风格库
          </button>
          <button className="inline-flex h-9 items-center gap-2 rounded-xl px-2.5 transition hover:bg-white/10 md:h-10 md:px-3">
            <PanelRight className="size-4" /> 9:16
          </button>
          <span className="hidden rounded-full bg-white/5 px-2.5 py-1 text-violet-300 md:inline">{summary.nodes}</span>
          <button className="hidden h-10 rounded-full bg-white px-5 text-zinc-950 transition hover:bg-zinc-100 sm:inline-flex">开会员</button>
        </div>
      </header>

      <section className="absolute inset-x-0 bottom-[18px] top-[124px] z-10 sm:top-[108px] md:top-[92px]">
        <button
          onClick={() => openMenu(selectedNodeId)}
          className="absolute left-5 top-[42%] z-30 grid size-16 -translate-y-1/2 place-items-center rounded-full bg-white text-zinc-950 shadow-[0_18px_44px_rgba(0,0,0,0.38)] transition duration-200 hover:scale-105"
          aria-label="添加节点"
          aria-expanded={menuOpen}
        >
          <Plus className="size-8" />
        </button>

        <div className="absolute inset-0 z-0" data-canvas-root onClick={handleBackgroundClick} onDoubleClick={handleCanvasDoubleClick}>
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_54%_42%,rgba(255,255,255,0.04),transparent_34%),radial-gradient(circle_at_22%_28%,rgba(255,255,255,0.04),transparent_24%)]" />
          <svg className="pointer-events-none absolute inset-0 size-full text-white/10" aria-hidden="true">
            <WorkflowEdgeLayer edges={visibleEdges} nodesById={nodeMap} selectedEdgeId={selectedEdgeId} onSelectEdge={selectEdge} />
          </svg>

          {visibleNodes.map((node) => (
            <WorkflowNodeCard
              key={node.id}
              node={node}
              selected={selectedNodeId === node.id}
              connectionDraft={connectionDraft}
              onSelect={() => selectNode(node.id)}
              onOpenAdd={() => openMenu(node.id)}
              onPortClick={(side) => handlePortClick(node.id, side)}
              onDragStart={(event) => startNodeDrag(node.id, event)}
            />
          ))}

          <div className="absolute left-1/2 top-5 z-20 -translate-x-1/2 text-[11px] font-medium tracking-[-0.01em] text-white/52">
            <span className="font-black uppercase tracking-[0.22em] text-cyan-200">m1 workflow</span>
            <span className="mx-2 text-white/18">•</span>
            <span className="hidden sm:inline">{summary.nodes} visible / {summary.edges} edges / {summary.hiddenAnchors} hidden anchors</span>
            <span className="mx-2 hidden text-white/18 sm:inline">•</span>
            <span className="hidden lg:inline">{statusLine}</span>
          </div>

          <div className="absolute bottom-6 left-5 z-20 flex items-center gap-2 rounded-full border border-white/10 bg-[#242529]/92 px-4 py-3 text-sm text-white/68 shadow-[0_18px_44px_rgba(0,0,0,0.34)] backdrop-blur-xl">
            <button className="inline-flex h-9 items-center gap-2 rounded-full bg-white px-4 text-sm font-black text-zinc-950 transition hover:bg-zinc-100" onClick={() => openMenu(selectedNodeId)}>
              <Plus className="size-4" /> 添加节点
            </button>
            <button className="grid size-9 place-items-center rounded-full transition hover:bg-white/10 hover:text-white" onClick={clearWorkspaceSelection}>
              <RotateCcw className="size-4" />
            </button>
            <button className="grid size-9 place-items-center rounded-full transition hover:bg-white/10 hover:text-white" onClick={() => setWorkflowJsonOpen((current) => !current)}>
              <RefreshCw className="size-4" />
            </button>
            <button className="grid size-9 place-items-center rounded-full transition hover:bg-white/10 hover:text-white" onClick={() => setBanner(canvasHelp)}>
              <HelpCircle className="size-4" />
            </button>
          </div>

          <div className="absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-[18px] border border-white/10 bg-[#232428]/92 p-2 shadow-[0_18px_44px_rgba(0,0,0,0.34)] backdrop-blur-xl">
            <WorkflowToolButton active icon={<Plus className="size-6" />} onClick={() => openMenu(selectedNodeId)} />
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
          selectedNode={selectedNode}
          selectedEdge={selectedEdge}
          selectedTemplate={selectedTemplate}
          selectedConnections={selectedConnections}
          workflowJson={workflowJson}
          workflowJsonOpen={workflowJsonOpen}
          onToggleJson={() => setWorkflowJsonOpen((current) => !current)}
          onCopyJson={copyWorkflowJson}
          onClearSelection={clearWorkspaceSelection}
          onDeleteSelection={deleteSelection}
          onReconnectSelectedEdge={toggleReconnectSelectedEdge}
          onOpenAdd={() => openMenu(selectedNodeId)}
          onPerformAction={performNodeAction}
          getNodeTitle={(nodeId) => getNodeTitle(workflow, nodeId)}
          statusLine={statusLine}
        />

        <div className="absolute right-5 top-5 z-20 hidden w-[360px] rounded-[22px] border border-white/10 bg-[#17181a]/90 px-4 py-3 text-sm font-medium text-white/54 shadow-[0_18px_44px_rgba(0,0,0,0.24)] backdrop-blur-xl xl:hidden">
          当前是桌面画布版；移动端后续会收敛成列表 + 底部抽屉。
        </div>
      </section>
    </main>
  );
}

function AddNodeMenu({ onPick }: { onPick: (label: string) => void }) {
  return (
    <div className="absolute left-[98px] top-[30%] z-40 w-[340px] overflow-hidden rounded-[26px] border border-white/10 bg-[#242426]/96 shadow-[0_24px_80px_rgba(0,0,0,0.46)] backdrop-blur-2xl">
      <div className="border-b border-white/8 px-4 py-3">
        <div className="text-sm font-black">添加节点</div>
        <p className="mt-1 text-xs text-white/42">复刻小云雀快捷新建，采用 Liblib 节点画布质感。</p>
      </div>
      <div className="max-h-[430px] space-y-1 overflow-auto p-3">
        {nodeMenu.map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.label} onClick={() => onPick(item.label)} className="group flex w-full cursor-pointer items-center gap-3 rounded-[18px] px-2.5 py-2.5 text-left transition duration-200 hover:bg-white/8">
              <span className="relative size-12 overflow-hidden rounded-[16px] bg-white/8">
                <img src={item.img} alt="" className="size-full object-cover opacity-55 transition duration-300 group-hover:scale-105 group-hover:opacity-75" />
                <span className="absolute inset-0 grid place-items-center bg-black/24"><Icon className="size-5 text-white" /></span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-black text-white">{item.label}</span>
                <span className="mt-0.5 block truncate text-xs text-white/46">{item.sub}</span>
              </span>
              <Plus className="size-4 text-white/28 transition group-hover:text-white" />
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
      className={`absolute z-10 rounded-[28px] border p-4 text-left shadow-[0_24px_68px_rgba(0,0,0,0.34)] backdrop-blur-xl transition duration-200 hover:-translate-y-1 ${className} ${
        selected
          ? strong
            ? "border-violet-300/70 bg-[#24212b]/96 ring-2 ring-violet-300/12"
            : "border-cyan-300/54 bg-[#202429]/96 ring-2 ring-cyan-300/10"
          : "border-white/11 bg-[#1d1e20]/94"
      }`}
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[15px] bg-white/8 text-white/74"><Icon className="size-5" /></span>
          <span className="min-w-0">
            <span className="block text-[19px] font-black tracking-[-0.05em] text-white">{title}</span>
            <span className="mt-1 block truncate text-xs font-semibold text-white/44">{meta}</span>
          </span>
        </div>
        <Plus className="mt-1 size-4 shrink-0 text-white/32" />
      </div>
      {children}
      <span className="absolute -left-3 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-[#111214] text-white/70">+</span>
      <span className="absolute -right-3 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-[#111214] text-white/70">+</span>
    </button>
  );
}

function NodeFooter({ left, right, warning = false, success = false }: { left: string; right: string; warning?: boolean; success?: boolean }) {
  return (
    <div className="mt-3 flex items-center justify-between gap-3 text-xs font-black">
      <span className="truncate text-white/70">{left}</span>
      <span className={warning ? "text-amber-300" : success ? "text-emerald-300" : "text-white/46"}>{right}</span>
    </div>
  );
}

function ParameterDock({ selected }: { selected: string }) {
  return (
    <aside className="absolute bottom-0 right-6 top-0 z-20 hidden w-[370px] overflow-hidden rounded-[28px] border border-white/10 bg-[#18191b]/96 shadow-[0_28px_86px_rgba(0,0,0,0.46)] backdrop-blur-2xl md:block">
      <div className="border-b border-white/8 p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-black tracking-[-0.05em]">节点参数</h2>
            <p className="mt-1 text-xs text-white/46">当前选中：{selected}</p>
          </div>
          <Maximize2 className="size-4 text-white/46" />
        </div>
        <div className="mt-4 grid grid-cols-3 gap-1 rounded-2xl bg-white/6 p-1">
          {tabs.map((tab, index) => (
            <span key={tab} className={`rounded-xl px-2 py-2 text-center text-xs font-black ${index === 0 ? "bg-white text-zinc-950" : "text-white/52"}`}>{tab}</span>
          ))}
        </div>
      </div>

      <div className="space-y-4 p-5">
        <Param label="模型" value="Seedance 2.0 Mini / Kling 1.6" />
        <Param label="参考" value="角色卡、场景卡、上一镜尾帧" />
        <Param label="输出" value="3 个候选 · 每个 5s" />
        <Param label="扣费" value="预估 18 credits" />

        <div className="rounded-[22px] border border-white/8 bg-white/[0.035] p-3">
          <div className="mb-3 flex items-center justify-between text-sm font-black">
            <span>参考资产</span>
            <span className="text-xs text-cyan-200">已固定 4 个</span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {["/_design-refs/xyq/cards/card-1.png", "/_design-refs/xyq/cards/card-2.png", "/_design-refs/xyq/cards/card-3.png", "/_design-refs/xyq/cards/card-4.png"].map((src) => (
              <img key={src} src={src} alt="" className="aspect-square rounded-[14px] object-cover" />
            ))}
          </div>
        </div>

        <div className="rounded-[22px] bg-[radial-gradient(circle_at_24%_18%,rgba(34,211,238,0.22),transparent_32%),linear-gradient(135deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02))] p-4">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-cyan-300/18 text-cyan-100"><WandSparkles className="size-5" /></span>
            <div>
              <div className="text-sm font-black">一致性检查</div>
              <p className="mt-1 text-xs leading-5 text-white/54">生成后自动对比角色脸型、服装轮廓、雨夜光源和上镜尾帧方向。</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white text-sm font-black text-zinc-950 transition hover:bg-zinc-100"><Sparkles className="size-4" />生成候选</button>
          <button className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/8 text-sm font-black text-white transition hover:bg-white/12"><CheckCircle2 className="size-4" />快速采用</button>
        </div>
      </div>
    </aside>
  );
}

function Param({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.065] px-4 py-3 text-sm">
      <span className="text-white/46">{label}</span>
      <span className="truncate font-black text-white/86">{value}</span>
    </div>
  );
}

function ToolButton({ icon, active = false }: { icon: ReactNode; active?: boolean }) {
  return <button className={`grid size-10 place-items-center rounded-xl transition duration-200 ${active ? "bg-white text-zinc-950" : "text-white/70 hover:bg-white/10 hover:text-white"}`}>{icon}</button>;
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
  return (
    <div
      className="absolute z-50 w-[356px] overflow-hidden rounded-[26px] border border-white/10 bg-[#242426]/96 shadow-[0_24px_80px_rgba(0,0,0,0.46)] backdrop-blur-2xl"
      data-menu
      style={position ? { left: position.x, top: position.y } : { left: 98, top: "30%" }}
    >
      <div className="border-b border-white/8 px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-black">添加节点</div>
            <p className="mt-1 text-xs text-white/42">{anchorLabel ? `基于 ${anchorLabel} 插入` : "从空白处插入，或先选中一个节点。"}</p>
          </div>
          <button className="grid size-9 place-items-center rounded-full bg-white/8 text-white/72 transition hover:bg-white/12" onClick={onClose}>
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="max-h-[470px] space-y-1 overflow-auto p-3">
        {workflowNodeTemplates.map((template) => {
          const Icon = getTemplateIcon(template.kind);
          return (
            <button
              key={template.kind}
              onClick={() => onPick(template.kind)}
              className="group flex w-full items-center gap-3 rounded-[18px] px-2.5 py-2.5 text-left transition duration-200 hover:bg-white/8"
            >
              <span className={`relative size-12 overflow-hidden rounded-[16px] ${getTemplateSwatch(template.kind)}`}>
                <span className="absolute inset-0 grid place-items-center bg-black/20">
                  <Icon className="size-5" />
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-black text-white">{template.label}</span>
                <span className="mt-0.5 block truncate text-xs text-white/46">{template.menuHint}</span>
              </span>
              <Plus className="size-4 text-white/28 transition group-hover:text-white" />
            </button>
          );
        })}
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
  onDragStart,
}: {
  node: WorkflowNode;
  selected: boolean;
  connectionDraft: ConnectionDraft | null;
  onSelect: () => void;
  onOpenAdd: () => void;
  onPortClick: (side: WorkflowPortSide) => void;
  onDragStart: (event: React.PointerEvent<HTMLElement>) => void;
}) {
  const template = getWorkflowNodeTemplate(node.kind as Exclude<WorkflowNodeKind, "start" | "end">);
  if (!template) return null;

  const meta = nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">];

  return (
    <article
      className={`absolute z-10 flex h-full cursor-grab select-none flex-col overflow-hidden rounded-[28px] border p-4 text-left shadow-[0_24px_68px_rgba(0,0,0,0.34)] backdrop-blur-xl transition duration-200 hover:-translate-y-1 active:cursor-grabbing ${selected ? meta.selected : meta.shell}`}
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
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <span className={`grid size-10 shrink-0 place-items-center rounded-[15px] ${meta.port} text-white`}>
            <meta.icon className="size-5 text-white" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="truncate text-[19px] font-black tracking-[-0.05em] text-white">{node.title}</div>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${getStatusChipClass(node.status)}`}>{node.status}</span>
            </div>
            <div className="mt-1 truncate text-xs font-semibold text-white/44">{node.subtitle}</div>
          </div>
        </div>
        <button
          className="grid size-8 shrink-0 place-items-center rounded-full bg-white/8 text-white/72 transition hover:bg-white/12"
          onClick={(event) => {
            event.stopPropagation();
            onOpenAdd();
          }}
          aria-label={`给 ${node.title} 添加后续节点`}
        >
          <Plus className="size-4" />
        </button>
      </div>

      <p className="mt-3 line-clamp-2 text-sm leading-6 text-white/70">{node.summary}</p>

      <div className="mt-3 flex-1 min-h-0">{renderPreview(node, meta.preview)}</div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {node.tags.map((tag) => (
          <span key={tag} className={`rounded-full border px-2 py-0.5 text-[11px] font-black ${meta.badge}`}>
            {tag}
          </span>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px] text-white/42">
        <span>{node.kind === "script" ? "允许多入" : "左进右出"}</span>
        <span>{connectionDraft?.nodeId === node.id ? "连线中" : "点击节点选中"}</span>
      </div>

      <PortButton
        side="input"
        active={connectionDraft?.nodeId === node.id && connectionDraft.side === "input"}
        onClick={(event) => {
          event.stopPropagation();
          onPortClick("input");
        }}
      />
      <PortButton
        side="output"
        active={connectionDraft?.nodeId === node.id && connectionDraft.side === "output"}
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
  onClick,
}: {
  side: WorkflowPortSide;
  active: boolean;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const isInput = side === "input";

  return (
    <button
      type="button"
      className={`absolute top-1/2 z-20 grid size-8 -translate-y-1/2 place-items-center rounded-full border transition duration-200 ${
        isInput ? "left-3" : "right-3"
      } ${
        active
          ? "border-cyan-300 bg-cyan-300 text-zinc-950 shadow-[0_0_0_6px_rgba(34,211,238,0.14)]"
          : "border-white/10 bg-[#0f1114] text-white/66 hover:border-white/20 hover:bg-white/10 hover:text-white"
      }`}
      aria-label={isInput ? "连接输入口" : "连接输出口"}
      title={isInput ? "输入口" : "输出口"}
      onClick={onClick}
    >
      <span className={`size-2 rounded-full ${active ? "bg-zinc-950" : "bg-white/75"}`} />
    </button>
  );
}

function WorkflowEdgeLayer({
  edges,
  nodesById,
  selectedEdgeId,
  onSelectEdge,
}: {
  edges: WorkflowEdge[];
  nodesById: Map<WorkflowNodeId, WorkflowNode>;
  selectedEdgeId: WorkflowEdgeId | null;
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
        const selected = selectedEdgeId === edge.id;
        const theme = edgeKindMeta[edge.kind];

        return (
          <g key={edge.id}>
            <path d={buildCurve(sourcePoint, targetPoint)} fill="none" stroke="transparent" strokeWidth={20} pointerEvents="stroke" onClick={() => onSelectEdge(edge.id)} />
            <path
              d={buildCurve(sourcePoint, targetPoint)}
              fill="none"
              stroke={theme.stroke}
              strokeWidth={selected ? 3.8 : 2.4}
              strokeLinecap="round"
              strokeDasharray={selected ? "0" : "5 8"}
              style={{ filter: "drop-shadow(0 0 12px rgba(255,255,255,0.08))" }}
            />
          </g>
        );
      })}
    </g>
  );
}

function WorkflowInspectorDock({
  selectedNode,
  selectedEdge,
  selectedTemplate,
  selectedConnections,
  workflowJson,
  workflowJsonOpen,
  onToggleJson,
  onCopyJson,
  onClearSelection,
  onDeleteSelection,
  onReconnectSelectedEdge,
  onOpenAdd,
  onPerformAction,
  getNodeTitle,
  statusLine,
}: {
  selectedNode?: WorkflowNode;
  selectedEdge?: WorkflowEdge;
  selectedTemplate?: ReturnType<typeof getWorkflowNodeTemplate>;
  selectedConnections: { incoming: WorkflowEdge[]; outgoing: WorkflowEdge[] } | null;
  workflowJson: string;
  workflowJsonOpen: boolean;
  onToggleJson: () => void;
  onCopyJson: () => void;
  onClearSelection: () => void;
  onDeleteSelection: () => boolean;
  onReconnectSelectedEdge: () => void;
  onOpenAdd: () => void;
  onPerformAction: (nodeId: WorkflowNodeId, action: WorkflowAction) => void;
  getNodeTitle: (nodeId: WorkflowNodeId) => string;
  statusLine: string;
}) {
  return (
    <aside className="absolute right-5 top-5 z-30 hidden h-[calc(100vh-126px)] w-[372px] overflow-hidden rounded-[28px] border border-white/10 bg-[#17181a]/96 shadow-[0_28px_86px_rgba(0,0,0,0.46)] backdrop-blur-2xl xl:block">
      <div className="border-b border-white/8 p-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-black tracking-[-0.05em]">
              <Maximize2 className="size-4 text-white/46" />
              Inspector
            </h2>
            <p className="mt-1 text-xs text-white/46">节点 / 连线 / JSON 一起看。</p>
          </div>
          <button className="grid size-9 place-items-center rounded-full bg-white/8 text-white/72 transition hover:bg-white/12" onClick={onClearSelection}>
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="h-[calc(100%-164px)] overflow-y-auto p-5">
        {selectedNode ? (
          <div className="space-y-4">
            <div className="rounded-[24px] border border-white/8 bg-white/[0.035] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`grid size-10 shrink-0 place-items-center rounded-[16px] ${nodeKindMeta[selectedNode.kind as Exclude<WorkflowNodeKind, "start" | "end">].port} text-white`}>
                      {(() => {
                        const Icon = nodeKindMeta[selectedNode.kind as Exclude<WorkflowNodeKind, "start" | "end">].icon;
                        return <Icon className="size-5" />;
                      })()}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-lg font-black tracking-[-0.04em] text-white">{selectedNode.title}</div>
                      <div className="truncate text-xs text-white/46">{selectedNode.subtitle}</div>
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-white/70">{selectedNode.detail}</p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-black ${getStatusChipClass(selectedNode.status)}`}>{selectedNode.status}</span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <InfoPill label="输入" value={selectedConnections?.incoming.length ?? 0} />
                <InfoPill label="输出" value={selectedConnections?.outgoing.length ?? 0} />
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {selectedNode.tags.map((tag) => (
                  <span key={tag} className="rounded-full border border-white/8 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/64">
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            {selectedTemplate ? (
              <div className="space-y-3 rounded-[24px] border border-white/8 bg-white/[0.035] p-4">
                <div className="text-sm font-black text-white">节点动作</div>
                <div className="flex flex-wrap gap-2">
                  {selectedNode.actions.map((action) => (
                    <button key={action.id} className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-black transition ${getActionButtonClass(action.kind)}`} onClick={() => onPerformAction(selectedNode.id, action)}>
                      {action.label}
                    </button>
                  ))}
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  {selectedNode.metrics.map((metric) => (
                    <InfoRow key={metric.label} label={metric.label} value={metric.value} />
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-3 rounded-[24px] border border-white/8 bg-white/[0.035] p-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-black text-white">节点参数</div>
                <button className="inline-flex items-center gap-1 rounded-full bg-white/8 px-3 py-1.5 text-xs font-black text-white/72 transition hover:bg-white/12" onClick={onOpenAdd}>
                  <Plus className="size-3.5" /> 从此加节点
                </button>
              </div>
              <pre className="max-h-56 overflow-auto rounded-[18px] border border-white/8 bg-black/20 p-3 text-xs leading-6 text-white/70">
                {JSON.stringify(selectedNode.config, null, 2)}
              </pre>
              <div className="flex gap-2">
                <button className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-white text-sm font-black text-zinc-950 transition hover:bg-zinc-100" onClick={() => onPerformAction(selectedNode.id, { id: "duplicate", label: "复制", hint: "", kind: "primary" } as WorkflowAction)}>
                  <Copy className="size-4" /> 复制节点
                </button>
                <button className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/8 text-sm font-black text-white transition hover:bg-white/12" onClick={onDeleteSelection}>
                  <Trash2 className="size-4" /> 删除节点
                </button>
              </div>
            </div>
          </div>
        ) : selectedEdge ? (
          <div className="space-y-4">
            <div className="rounded-[24px] border border-white/8 bg-white/[0.035] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-black text-white">连线 · {describeWorkflowEdgeKind(selectedEdge.kind)}</div>
                  <p className="mt-1 text-xs leading-5 text-white/42">{selectedEdge.note}</p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-black ${edgeKindMeta[selectedEdge.kind].badge}`}>{selectedEdge.label}</span>
              </div>
              <div className="mt-4 space-y-2 rounded-[20px] border border-white/8 bg-black/20 p-3 text-sm text-white/74">
                <InfoRow label="源节点" value={`${getNodeTitle(selectedEdge.source.nodeId)} · output`} />
                <InfoRow label="目标节点" value={`${getNodeTitle(selectedEdge.target.nodeId)} · input`} />
              </div>
              <div className="mt-4 flex gap-2">
                <button className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-white text-sm font-black text-zinc-950 transition hover:bg-zinc-100" onClick={onReconnectSelectedEdge}>
                  <MoveRight className="size-4" /> 重连
                </button>
                <button className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/8 text-sm font-black text-white transition hover:bg-white/12" onClick={onDeleteSelection}>
                  <Trash2 className="size-4" /> 删除连线
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-[24px] border border-white/8 bg-white/[0.035] p-4">
              <div className="text-sm font-black text-white">未选中任何节点</div>
              <p className="mt-2 text-sm leading-6 text-white/64">点节点选中，点边查看连线，点端口连接。右侧 JSON 区会随 workflow 变化实时更新。</p>
            </div>
            <div className="rounded-[24px] border border-white/8 bg-white/[0.035] p-4">
              <div className="text-sm font-black text-white">当前草稿</div>
              <p className="mt-2 text-sm leading-6 text-white/64">{statusLine}</p>
              <div className="mt-4 rounded-[20px] bg-cyan-300/10 p-3 text-xs leading-5 text-cyan-100">{canvasHelp}</div>
            </div>
          </div>
        )}

        <div className="mt-5 space-y-3 rounded-[24px] border border-white/8 bg-white/[0.035] p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-black text-white">workflow JSON</div>
              <p className="mt-1 text-xs leading-5 text-white/42">隐藏锚点也会保留在 schema 中。</p>
            </div>
            <div className="flex gap-2">
              <button className="inline-flex h-9 items-center gap-2 rounded-full bg-white/8 px-3 text-xs font-black text-white transition hover:bg-white/12" onClick={onCopyJson}>
                <Copy className="size-3.5" /> 复制
              </button>
              <button className="grid size-9 place-items-center rounded-full bg-white/8 text-white/72 transition hover:bg-white/12" onClick={onToggleJson}>
                <ChevronDown className={`size-4 transition ${workflowJsonOpen ? "rotate-180" : ""}`} />
              </button>
            </div>
          </div>
          {workflowJsonOpen ? (
            <pre className="max-h-[360px] overflow-auto rounded-[18px] border border-white/8 bg-black/24 p-3 text-[11px] leading-5 text-white/72">
              {workflowJson}
            </pre>
          ) : null}
        </div>
      </div>
    </aside>
  );
}

function WorkflowToolButton({ icon, active = false, onClick }: { icon: ReactNode; active?: boolean; onClick: () => void }) {
  return <button className={`grid size-10 place-items-center rounded-xl transition duration-200 ${active ? "bg-white text-zinc-950" : "text-white/70 hover:bg-white/10 hover:text-white"}`} onClick={onClick}>{icon}</button>;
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
  return workflow.nodes.find((node) => node.kind === "script")?.id ?? workflow.nodes.find((node) => isRenderableNode(node))?.id ?? null;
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
    case "video":
      return "bg-[radial-gradient(circle_at_36%_24%,rgba(255,255,255,0.95),transparent_22%),linear-gradient(135deg,#701a75,#d946ef)] text-fuchsia-100";
    case "script":
      return "bg-[radial-gradient(circle_at_36%_24%,rgba(255,255,255,0.95),transparent_22%),linear-gradient(135deg,#0f172a,#94a3b8)] text-slate-100";
    default:
      return "bg-white/10 text-white";
  }
}

function getActionButtonClass(kind: WorkflowAction["kind"]) {
  switch (kind) {
    case "primary":
      return "bg-white text-zinc-950 hover:bg-zinc-100";
    case "secondary":
      return "bg-white/8 text-white hover:bg-white/12";
    case "ghost":
      return "border border-white/12 bg-transparent text-white/70 hover:bg-white/8";
    default:
      return "bg-white/8 text-white";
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

function renderPreview(node: WorkflowNode, previewTone: string) {
  switch (node.preview.kind) {
    case "image-grid":
      return (
        <div className={`grid h-full grid-cols-3 gap-1.5 rounded-[20px] bg-gradient-to-br ${previewTone} p-2`}>
          {node.preview.assets?.slice(0, 3).map((src, index) => (
            <img key={src} src={src} alt="" className={`h-full w-full rounded-[14px] object-cover ${index === 1 ? "object-[45%_50%]" : ""}`} />
          ))}
        </div>
      );
    case "image":
      return (
        <div className={`flex h-full flex-col overflow-hidden rounded-[20px] border border-white/8 bg-gradient-to-br ${previewTone}`}>
          <img src={node.preview.assets?.[0] ?? ""} alt="" className="h-[150px] w-full object-cover opacity-80 saturate-125" />
          <div className="flex-1 p-3 text-xs text-white/72">
            <div className="font-black text-white">{node.preview.caption}</div>
            <div className="mt-1 leading-5">场景卡用于锁定空间方向与主光源。</div>
          </div>
        </div>
      );
    case "text":
      return (
        <div className={`flex h-full flex-col justify-between rounded-[20px] border border-white/8 bg-gradient-to-br ${previewTone} p-3`}>
          <div className="rounded-[16px] bg-black/24 p-3 text-sm leading-6 text-white/76">{node.preview.text}</div>
          <div className="mt-3 text-[11px] font-black uppercase tracking-[0.18em] text-white/42">{node.preview.caption}</div>
        </div>
      );
    case "video":
      return (
        <div className={`grid h-full grid-cols-[1.2fr_0.8fr] gap-2 rounded-[20px] bg-gradient-to-br ${previewTone} p-2`}>
          <div className="relative overflow-hidden rounded-[16px] bg-black/30">
            <img src={node.preview.assets?.[0] ?? ""} alt="" className="size-full object-cover opacity-80" />
            <div className="absolute inset-0 grid place-items-center bg-black/20 text-white/84">
              <Film className="size-10" />
            </div>
          </div>
          <div className="grid gap-2">
            <img src={node.preview.assets?.[1] ?? node.preview.assets?.[0] ?? ""} alt="" className="h-full min-h-0 rounded-[16px] object-cover opacity-90" />
            <div className="rounded-[16px] bg-white/10 p-2 text-[11px] font-black text-white/86">
              {node.preview.caption}
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {node.preview.scores?.map((score) => (
                  <span key={score.label} className="rounded-full bg-white/10 px-2 py-1 text-center text-[10px]">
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
        <div className={`flex h-full items-center justify-center rounded-[20px] border border-dashed border-white/14 bg-gradient-to-br ${previewTone} p-3`}>
          <div className="text-center">
            <Upload className="mx-auto size-10 text-white/30" />
            <div className="mt-3 text-sm font-black text-white/72">{node.preview.caption}</div>
            <div className="mt-1 text-xs leading-5 text-white/40">拖入参考图或上传</div>
          </div>
        </div>
      );
    default:
      return null;
  }
}

