"use client";

import {
  Box,
  Boxes,
  Bot,
  ChevronDown,
  Clapperboard,
  Copy,
  Film,
  ImageIcon,
  Maximize2,
  MoveRight,
  Plus,
  Sparkles,
  Search,
  Trash2,
  Type,
  Upload,
  UserRound,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { type ComponentType, useEffect, useMemo, useRef, useState } from "react";

import {
  addWorkflowNode,
  createEmptyWorkflow,
  connectWorkflowNodes,
  createSeedWorkflow,
  describeWorkflowEdgeKind,
  getWorkflowEdge,
  getWorkflowNode,
  getWorkflowNodeEdges,
  getWorkflowNodeTemplate,
  getWorkflowVisibleEdges,
  getWorkflowVisibleNodes,
  loadWorkflow,
  removeWorkflowEdge,
  removeWorkflowNode,
  saveWorkflow,
  serializeWorkflow,
  workflowNodeTemplates,
  type WorkflowDocument,
  type DirectorReferenceVideoMeta,
  type WorkflowEdge,
  type WorkflowEdgeId,
  type WorkflowEdgeKind,
  type WorkflowNode,
  type WorkflowNodeId,
  type WorkflowNodeKind,
  type WorkflowPortSide,
  type WorkflowPoint,
} from "@/lib/zhiying/workflow-model";
import { m1SeedAssetLibrary } from "@/lib/zhiying/asset-fixtures";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import { AgentPanel } from "@/components/agent/agent-panel";
import { createAgentPreview, type AgentMessage, type AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import { WorkspaceShell, type WorkspaceView } from "@/components/create/workspace-shell";
import { WorldbookEditor, WorldbookSidebar } from "@/components/worldbook/worldbook-panel";
import { createDefaultWorldbook, loadWorldbook, saveWorldbook, type WorldbookDocument, type WorldbookEntry, type WorldbookEntryKind } from "@/lib/zhiying/worldbook-model";

const tabs = ["生成参数", "参考资产", "快选结果"] as const;
type InspectorTab = (typeof tabs)[number];

type PersistenceState = "loading" | "saved" | "error";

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
  maxX: number;
  maxY: number;
  moved: boolean;
};

type PanDraft = {
  startClientX: number;
  startClientY: number;
  startScrollLeft: number;
  startScrollTop: number;
  moved: boolean;
};

type DirectorDeskCapture = {
  dataUrl: string;
  fileName: string;
};

type InspectorAsset = {
  src: string;
  title: string;
  meta: string;
};

type DirectorDeskReferenceVideo = DirectorReferenceVideoMeta & { blob: Blob; url: string };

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
  referenceVideo?: DirectorDeskReferenceVideo;
};

type ConnectionPreview = {
  nodeId: WorkflowNodeId;
  side: WorkflowPortSide;
  x: number;
  y: number;
};

const canvasHelp = "先点输出口，再点输入口；也可以反过来。";
const CANVAS_WORLD_WIDTH = 2400;
const CANVAS_WORLD_HEIGHT = 1600;
const CANVAS_MIN_ZOOM = 0.4;
const CANVAS_MAX_ZOOM = 2;
const CANVAS_ZOOM_STEP = 0.1;
const CANVAS_DESKTOP_FIT_ZOOM = 0.9;

const nodeKindMeta = {
  character: { label: "角色", icon: UserRound, port: "bg-[#35c6d8]", badge: "border-[#215d66] bg-[#15383d] text-[#8debf2]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#53d7e3] ring-2 ring-[#35c6d8]/20", preview: "from-[#15383d] to-[#202225]" },
  scene: { label: "场景", icon: Boxes, port: "bg-[#4ac994]", badge: "border-[#245b48] bg-[#17362d] text-[#93e9bf]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#55d7a3] ring-2 ring-[#4ac994]/20", preview: "from-[#17362d] to-[#202225]" },
  shot: { label: "分镜", icon: Clapperboard, port: "bg-[#9a7cf5]", badge: "border-[#514078] bg-[#2b2146] text-[#c9baff]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#ae98ff] ring-2 ring-[#9a7cf5]/20", preview: "from-[#2b2146] to-[#202225]" },
  image: { label: "图片", icon: ImageIcon, port: "bg-[#e7ad3c]", badge: "border-[#6d5224] bg-[#3b2b12] text-[#f7d995]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#f0c65f] ring-2 ring-[#e7ad3c]/20", preview: "from-[#3b2b12] to-[#202225]" },
  director: { label: "3D", icon: Box, port: "bg-[#9ca3af]", badge: "border-[#4b5058] bg-[#2b2e33] text-[#d9dde3]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#c6cbd2] ring-2 ring-white/10", preview: "from-[#2b2e33] to-[#202225]" },
  video: { label: "视频", icon: Film, port: "bg-[#a875f4]", badge: "border-[#5b3d86] bg-[#34224d] text-[#d6b8ff]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#bd8cff] ring-2 ring-[#a875f4]/20", preview: "from-[#34224d] to-[#202225]" },
  script: { label: "思考", icon: Type, port: "bg-[#9298a3]", badge: "border-[#444951] bg-[#292c31] text-[#d1d4da]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#b5bac4] ring-2 ring-[#9298a3]/20", preview: "from-[#292c31] to-[#202225]" },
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

const emptyCanvasSkills = [
  { kind: "script", title: "故事脚本生成", note: "先写一段可拆镜脚本" },
  { kind: "character", title: "角色三视图", note: "建立人物一致性锚点" },
  { kind: "image", title: "首帧图生视频", note: "从参考图开始生成镜头" },
  { kind: "director", title: "3D 导演台", note: "先摆场景、人物和机位" },
] satisfies Array<{ kind: Exclude<WorkflowNodeKind, "start" | "end">; title: string; note: string }>;

export function XyqCreateFlow({ prompt }: { prompt: string }) {
  const cleanPrompt = prompt.trim();
  const seedWorkflow = useMemo(() => (cleanPrompt ? createSeedWorkflow(cleanPrompt) : createEmptyWorkflow()), [cleanPrompt]);
  const [workflow, setWorkflow] = useState<WorkflowDocument>(seedWorkflow);
  const [selectedNodeId, setSelectedNodeId] = useState<WorkflowNodeId | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<WorkflowEdgeId | null>(null);
  const [connectionDraft, setConnectionDraft] = useState<ConnectionDraft | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchorNodeId, setMenuAnchorNodeId] = useState<WorkflowNodeId | null>(null);
  const [menuPosition, setMenuPosition] = useState<WorkflowPoint | null>(null);
  const [dragDraft, setDragDraft] = useState<DragDraft | null>(null);
  const [panDraft, setPanDraft] = useState<PanDraft | null>(null);
  const [connectionPreview, setConnectionPreview] = useState<ConnectionPreview | null>(null);
  const [banner, setBanner] = useState(canvasHelp);
  const [directorDesk, setDirectorDesk] = useState<DirectorDeskState | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>(tabs[0]);
  const [workflowJsonOpen, setWorkflowJsonOpen] = useState(false);
  const [persistenceState, setPersistenceState] = useState<PersistenceState>("loading");
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>("workflow");
  const [leftOpen, setLeftOpen] = useState(true);
  const [agentOpen, setAgentOpen] = useState(true);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileAgentOpen, setMobileAgentOpen] = useState(false);
  const [worldbook, setWorldbook] = useState<WorldbookDocument>(() => createDefaultWorldbook(seedWorkflow.projectId));
  const [worldbookSelectedId, setWorldbookSelectedId] = useState<string | null>(null);
  const [worldbookQuery, setWorldbookQuery] = useState("");
  const [worldbookKind, setWorldbookKind] = useState<WorldbookEntryKind | "all">("all");
  const [canvasZoom, setCanvasZoom] = useState(1);
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [agentPreview, setAgentPreview] = useState<AgentOperationPreview | null>(null);
  const [agentSnapshots, setAgentSnapshots] = useState<WorkflowDocument[]>([]);
  const [agentFocusToken, setAgentFocusToken] = useState(0);
  const [assetLibrary] = useState<AssetLibrary>(m1SeedAssetLibrary);
  const canvasRootRef = useRef<HTMLDivElement | null>(null);
  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const canvasZoomRef = useRef(1);
  const suppressCanvasClickRef = useRef(false);
  const suppressNodeClickRef = useRef(false);
  const suppressPortClickRef = useRef(false);
  const connectionPointerHadDraftRef = useRef(false);
  const panMovedRef = useRef(false);
  const workflowLoadedRef = useRef(false);
  const skipNextSaveRef = useRef(true);
  const directorVideoUrlsRef = useRef(new Map<WorkflowNodeId, string>());
  const worldbookLoadedRef = useRef(false);

  useEffect(() => () => {
    directorVideoUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    workflowLoadedRef.current = false;
    skipNextSaveRef.current = true;
    setPersistenceState("loading");
    let storedWorkflow: WorkflowDocument | null = null;
    try {
      storedWorkflow = loadWorkflow(window.localStorage, seedWorkflow.projectId);
      if (!storedWorkflow) saveWorkflow(window.localStorage, seedWorkflow);
      setPersistenceState("saved");
    } catch {
      setPersistenceState("error");
    }
    setWorkflow(storedWorkflow ?? seedWorkflow);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setMenuOpen(false);
    setMenuAnchorNodeId(null);
    setMenuPosition(null);
    setDragDraft(null);
    setPanDraft(null);
    setConnectionPreview(null);
    setInspectorTab(tabs[0]);
    setWorkflowJsonOpen(false);
    setDirectorDesk(null);
    setBanner(canvasHelp);
    setWorkspaceView("workflow");
    setWorldbookSelectedId(null);
    setAgentMessages([]);
    setAgentPreview(null);
    setAgentSnapshots([]);
    setCanvasZoom(1);
    workflowLoadedRef.current = true;
  }, [seedWorkflow]);

  useEffect(() => {
    if (!workflowLoadedRef.current) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    try {
      saveWorkflow(window.localStorage, workflow);
      setPersistenceState("saved");
    } catch {
      setPersistenceState("error");
    }
  }, [workflow]);

  useEffect(() => {
    worldbookLoadedRef.current = false;
    const fallback = createDefaultWorldbook(seedWorkflow.projectId);
    setWorldbook(loadWorldbook(window.localStorage, fallback));
    worldbookLoadedRef.current = true;
  }, [seedWorkflow.projectId]);

  useEffect(() => {
    if (!worldbookLoadedRef.current) return;
    try {
      saveWorldbook(window.localStorage, worldbook);
    } catch {
      setBanner("世界书保存失败，当前内容仍保留在页面中。");
    }
  }, [worldbook]);

  useEffect(() => {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;
    const mobile = window.matchMedia("(max-width: 767px)").matches;
    const initialZoom = mobile ? 1 : CANVAS_DESKTOP_FIT_ZOOM;
    canvasZoomRef.current = initialZoom;
    setCanvasZoom(initialZoom);

    const frame = window.requestAnimationFrame(() => {
      viewport.scrollTo({ left: mobile ? 440 : 292, top: mobile ? 72 : 36 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [seedWorkflow]);

  const visibleNodes = getWorkflowVisibleNodes(workflow);
  const visibleEdges = getWorkflowVisibleEdges(workflow);
  const isCanvasEmpty = visibleNodes.length === 0;
  const selectedNode = selectedNodeId ? getWorkflowNode(workflow, selectedNodeId) : undefined;
  const selectedEdge = selectedEdgeId ? getWorkflowEdge(workflow, selectedEdgeId) : undefined;
  const nodeMap = new Map(visibleNodes.map((node) => [node.id, node] as const));
  const workflowJson = serializeWorkflow(workflow);
  const selectedConnections = selectedNode ? getWorkflowNodeEdges(workflow, selectedNode.id) : null;
  const statusLine = connectionDraft
    ? `${connectionDraft.side === "output" ? "输出" : "输入"} · ${getNodeTitle(workflow, connectionDraft.nodeId)}${connectionDraft.replaceEdgeId ? " · 重连" : ""}`
    : banner;
  const showStatusLine = statusLine !== canvasHelp;
  const selectedWorldbookEntry = worldbook.entries.find((entry) => entry.id === worldbookSelectedId);
  const agentTargetTitle = selectedNode?.title ?? selectedWorldbookEntry?.title ?? null;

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
    const anchor = anchorNodeId === undefined ? selectedNodeId : anchorNodeId;
    const anchorNode = anchor ? getWorkflowNode(workflow, anchor) : undefined;
    const viewport = canvasViewportRef.current;
    let resolvedPosition = position ?? null;

    if (viewport) {
      const menuWidth = 300 / canvasZoom;
      const menuHeight = 440 / canvasZoom;
      const gutter = 10 / canvasZoom;
      const visibleLeft = viewport.scrollLeft / canvasZoom + gutter;
      const visibleTop = viewport.scrollTop / canvasZoom + gutter;
      const visibleWidth = viewport.clientWidth / canvasZoom;
      const visibleHeight = viewport.clientHeight / canvasZoom;
      const maxX = Math.max(visibleLeft, visibleLeft + visibleWidth - menuWidth - gutter);
      const maxY = Math.max(visibleTop, visibleTop + visibleHeight - menuHeight - gutter);

      if (resolvedPosition) {
        resolvedPosition = {
          x: clamp(resolvedPosition.x, visibleLeft, maxX),
          y: clamp(resolvedPosition.y, visibleTop, maxY),
        };
      } else if (anchorNode) {
        const desiredRight = anchorNode.box.x + anchorNode.box.width + 14;
        resolvedPosition = {
          x: desiredRight <= maxX ? desiredRight : clamp(anchorNode.box.x - menuWidth - 14, visibleLeft, maxX),
          y: clamp(anchorNode.box.y - 12, visibleTop, maxY),
        };
      }
    }

    setMenuAnchorNodeId(anchor ?? null);
    setMenuPosition(resolvedPosition);
    setMenuOpen(true);
    if (anchor) {
      setSelectedNodeId(anchor);
      setSelectedEdgeId(null);
    }
  }

  function selectNode(nodeId: WorkflowNodeId) {
    if (suppressNodeClickRef.current) {
      suppressNodeClickRef.current = false;
      return;
    }

    const node = getWorkflowNode(workflow, nodeId);
    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    setMenuOpen(false);
    setInspectorTab(node?.kind === "video" ? "快选结果" : "生成参数");
    setBanner(node ? `已选中 ${node.title}。` : canvasHelp);
  }

  function selectWorldbookEntry(id: string) {
    setWorldbookSelectedId(id);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setBanner(`已定位世界书条目 ${worldbook.entries.find((entry) => entry.id === id)?.title ?? ""}。`);
  }

  function createWorldbookEntry(entry: WorldbookEntry) {
    setWorldbook((current) => ({ ...current, entries: [...current.entries, entry], updatedAt: new Date().toISOString() }));
    setWorldbookSelectedId(entry.id);
    setWorkspaceView("worldbook");
    setBanner(`已新增世界书条目 ${entry.title}。`);
  }

  function updateProjectTitle(nextTitle: string) {
    const title = nextTitle.trim() || "未命名项目";
    setWorkflow((current) => (current.title === title ? current : { ...current, title, updatedAt: new Date().toISOString() }));
    setBanner(`已将项目命名为 ${title}。`);
  }

  function clearCanvas() {
    if (visibleNodes.length > 0 && !window.confirm("清空当前画布中的所有节点和连线？")) return;

    setWorkflow((current) => ({
      ...current,
      prompt: "",
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.filter((node) => node.visible === false),
      edges: [],
    }));
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setConnectionPreview(null);
    setBanner("已清空画布。可以双击空白处添加节点。");
  }

  function exportWorkflow() {
    const blob = new Blob([serializeWorkflow(workflow)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${workflow.title.replace(/[\\/:*?"<>|]/gu, "-") || "zhiying-workflow"}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setBanner("工作流 JSON 已导出。");
  }

  function locateNode(nodeId: WorkflowNodeId) {
    const node = getWorkflowNode(workflow, nodeId);
    const viewport = canvasViewportRef.current;
    if (!node || !viewport) return;

    selectNode(nodeId);
    const zoom = canvasZoomRef.current || 1;
    window.requestAnimationFrame(() => {
      viewport.scrollTo({
        left: Math.max(0, (node.box.x + node.box.width / 2) * zoom - viewport.clientWidth / 2),
        top: Math.max(0, (node.box.y + node.box.height / 2) * zoom - viewport.clientHeight / 2),
        behavior: "smooth",
      });
    });
  }

  function focusAgentOnNode(nodeId: WorkflowNodeId, locate = true) {
    const node = getWorkflowNode(workflow, nodeId);
    if (!node) return;

    if (locate) {
      locateNode(nodeId);
    } else {
      setSelectedNodeId(nodeId);
      setSelectedEdgeId(null);
      setMenuOpen(false);
    }
    setAgentOpen(true);
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setMobileLeftOpen(false);
      setMobileAgentOpen(true);
    }
    setAgentFocusToken((current) => current + 1);
    setBanner(`已将 ${node.title} 设为 Agent 当前对象。`);
  }

  function updateWorldbookEntry(entry: WorldbookEntry) {
    setWorldbook((current) => ({ ...current, entries: current.entries.map((item) => (item.id === entry.id ? entry : item)), updatedAt: new Date().toISOString() }));
  }

  function deleteWorldbookEntry(id: string) {
    const entry = worldbook.entries.find((item) => item.id === id);
    if (!entry || !window.confirm(`删除世界书条目“${entry.title}”？`)) return;
    setWorldbook((current) => ({ ...current, entries: current.entries.filter((item) => item.id !== id), updatedAt: new Date().toISOString() }));
    setWorldbookSelectedId(null);
    setBanner(`已删除世界书条目 ${entry.title}。`);
  }

  function handleAgentSubmit(text: string) {
    const userMessage: AgentMessage = { id: `agent_message_${Date.now()}`, role: "user", text };
    const preview = createAgentPreview(text, { selectedNodeId, selectedNodeTitle: agentTargetTitle });
    setAgentMessages((current) => [...current, userMessage]);
    if (preview) {
      setAgentPreview(preview);
      setAgentMessages((current) => [...current, { id: `${preview.id}_message`, role: "assistant", text: "我先整理成一组可回看的画布操作，应用前不会修改工作流。" }]);
      setBanner(canvasHelp);
    } else {
      setAgentMessages((current) => [...current, { id: `agent_message_${Date.now()}_reply`, role: "assistant", text: "我可以帮你添加节点、整理当前节点，或生成视频候选。请明确要执行的动作。" }]);
    }
  }

  function applyAgentPreview() {
    if (!agentPreview) return;
    if (agentPreview.operations.some((operation) => operation.confirmRequired) && !window.confirm("该操作会触发生成或额度消耗，确认继续？")) return;
    setAgentSnapshots((current) => [...current, workflow].slice(-8));
    let nextWorkflow = workflow;
    for (const operation of agentPreview.operations) {
      if (operation.kind === "add-node" && operation.nodeKind) {
        const anchor = selectedNodeId ? getWorkflowNode(nextWorkflow, selectedNodeId) : undefined;
        const inserted = addWorkflowNode(nextWorkflow, operation.nodeKind, getSpawnPosition(operation.nodeKind, anchor, nextWorkflow), { connectFromNodeId: anchor?.id, status: "default" });
        nextWorkflow = inserted.workflow;
        if (inserted.nodeId) setSelectedNodeId(inserted.nodeId);
      } else if (operation.kind === "delete-node" && operation.targetNodeId) {
        nextWorkflow = removeWorkflowNode(nextWorkflow, operation.targetNodeId);
        setSelectedNodeId(null);
      } else if (operation.kind === "update-node" && operation.targetNodeId) {
        nextWorkflow = { ...nextWorkflow, updatedAt: new Date().toISOString(), nodes: nextWorkflow.nodes.map((node) => (node.id === operation.targetNodeId ? { ...node, status: "active" } : node)) };
      } else if (operation.kind === "generate-video") {
        const video = nextWorkflow.nodes.find((node) => node.kind === "video");
        if (video) nextWorkflow = { ...nextWorkflow, updatedAt: new Date().toISOString(), nodes: nextWorkflow.nodes.map((node) => (node.id === video.id ? { ...node, status: "generating" } : node)) };
      }
    }
    setWorkflow(nextWorkflow);
    setAgentPreview(null);
    setAgentMessages((current) => [...current, { id: `agent_message_${Date.now()}_applied`, role: "assistant", text: "已应用到画布，并生成了一个可撤销快照。" }]);
    setBanner("Agent 操作已应用。");
  }

  function undoAgentOperation() {
    const previous = agentSnapshots.at(-1);
    if (!previous) return;
    setWorkflow(previous);
    setAgentSnapshots((current) => current.slice(0, -1));
    setAgentMessages((current) => [...current, { id: `agent_message_${Date.now()}_undo`, role: "assistant", text: "已撤销上一组 Agent 操作。" }]);
    setBanner("已撤销 Agent 操作。");
  }

  function handleCanvasDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const assetId = event.dataTransfer.getData("application/x-zhiying-asset");
    const asset = assetLibrary.referenceImages.find((item) => item.id === assetId);
    if (!asset) return;
    const point = toCanvasPoint(event.clientX, event.clientY);
    const kind: Exclude<WorkflowNodeKind, "start" | "end"> = asset.role === "scene-background" ? "scene" : asset.role === "style" ? "image" : "character";
    const inserted = addWorkflowNode(workflow, kind, getSpawnPosition(kind, undefined, workflow, point), { title: asset.label, summary: asset.notes, config: { assetId: asset.id }, status: "active" });
    setWorkflow(inserted.workflow);
    setSelectedNodeId(inserted.nodeId ?? null);
    setSelectedEdgeId(null);
    setBanner(`已将资产 ${asset.label} 放入画布。`);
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

  function receiveDirectorDeskReferenceVideo(nodeId: WorkflowNodeId, video: DirectorDeskReferenceVideo) {
    const previousUrl = directorVideoUrlsRef.current.get(nodeId);
    if (previousUrl) URL.revokeObjectURL(previousUrl);
    directorVideoUrlsRef.current.set(nodeId, video.url);
    setDirectorDesk((current) => {
      return current ? { ...current, referenceVideo: video } : current;
    });
    const metadata: DirectorReferenceVideoMeta = {
      fileName: video.fileName,
      mimeType: video.mimeType,
      durationMs: video.durationMs,
      fps: video.fps,
      width: video.width,
      height: video.height,
      cameraPath: video.cameraPath,
      availableInSession: true,
    };
    setWorkflow((current) => {
      const downstreamVideoNodeIds = new Set(getDownstreamVideoNodeIds(current, nodeId));
      return {
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => {
          if (node.id === nodeId) return {
              ...node,
              status: "success",
              directorReferenceVideo: metadata,
              metrics: [
                { label: "运镜", value: `${Math.round(video.durationMs / 100) / 10}s` },
                ...node.metrics.filter((metric) => metric.label !== "运镜").slice(0, 1),
              ],
            };
          if (downstreamVideoNodeIds.has(node.id)) return {
            ...node,
            status: node.status === "generating" ? node.status : "active",
            directorReferenceVideo: metadata,
          };
          return node;
        }),
      };
    });
    setBanner(`已接收 ${Math.round(video.durationMs / 100) / 10}s 3D 运镜参考，已通过连线供下游视频节点使用。`);
  }

  function selectEdge(edgeId: WorkflowEdgeId) {
    setSelectedEdgeId(edgeId);
    setSelectedNodeId(null);
    setMenuOpen(false);
  }

  function toCanvasPoint(clientX: number, clientY: number) {
    const viewport = canvasViewportRef.current;
    const rect = viewport?.getBoundingClientRect();
    if (!rect) {
      return { x: clientX, y: clientY };
    }

    const zoom = canvasZoomRef.current || 1;
    return {
      x: (clientX - rect.left + (viewport?.scrollLeft ?? 0)) / zoom,
      y: (clientY - rect.top + (viewport?.scrollTop ?? 0)) / zoom,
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

  function insertSkillNode(kind: Exclude<WorkflowNodeKind, "start" | "end">) {
    const viewport = canvasViewportRef.current;
    const zoom = canvasZoomRef.current || 1;
    const template = getWorkflowNodeTemplate(kind);
    const width = template?.box.width ?? 180;
    const height = template?.box.height ?? 120;
    const position = viewport
      ? {
          x: (viewport.scrollLeft + viewport.clientWidth / 2) / zoom - width / 2,
          y: (viewport.scrollTop + viewport.clientHeight / 2) / zoom - height / 2,
        }
      : { x: 720, y: 420 };
    const inserted = addWorkflowNode(workflow, kind, position, { status: "active" });

    setWorkflow(inserted.workflow);
    setSelectedNodeId(inserted.nodeId ?? null);
    setSelectedEdgeId(null);
    setBanner(`已创建 ${getNodeDisplayLabel(kind)}。`);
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

  function completeConnection(draft: ConnectionDraft, nodeId: WorkflowNodeId, side: WorkflowPortSide) {
    if (draft.nodeId === nodeId && draft.side === side) {
      setConnectionDraft(null);
      setConnectionPreview(null);
      setBanner("已取消连线。");
      return;
    }

    if (draft.side === side) {
      setConnectionDraft({ nodeId, side, replaceEdgeId: draft.replaceEdgeId });
      setConnectionPreview(null);
      setBanner(side === "output" ? "已切换源输出口。" : "已切换目标输入口。");
      return;
    }

    const source = draft.side === "output" ? draft : { nodeId, side };
    const target = draft.side === "input" ? draft : { nodeId, side };

    if (source.nodeId === target.nodeId) {
      setConnectionDraft(null);
      setConnectionPreview(null);
      setBanner("同一个节点不能自连。");
      return;
    }

    let nextWorkflow = workflow;
    if (draft.replaceEdgeId) {
      nextWorkflow = removeWorkflowEdge(nextWorkflow, draft.replaceEdgeId);
    }

    const edgeCountBefore = nextWorkflow.edges.length;
    const result = connectWorkflowNodes(nextWorkflow, source.nodeId, target.nodeId);
    const duplicate = Boolean(result.edgeId) && result.workflow.edges.length === edgeCountBefore;
    setWorkflow(result.workflow);
    setConnectionDraft(null);
    setConnectionPreview(null);
    setSelectedNodeId(result.edgeId ? null : target.nodeId);
    setSelectedEdgeId(result.edgeId ?? null);
    setBanner(
      !result.edgeId
        ? "连接失败，请重试。"
        : duplicate
          ? "这两个节点已经连接，无需重复添加。"
          : `已连接 ${getNodeTitle(result.workflow, source.nodeId)} → ${getNodeTitle(result.workflow, target.nodeId)}。`
    );
  }

  function handlePortClick(nodeId: WorkflowNodeId, side: WorkflowPortSide) {
    if (suppressPortClickRef.current) {
      suppressPortClickRef.current = false;
      return;
    }

    if (!connectionDraft) {
      beginConnectionDraft(nodeId, side);
      setConnectionPreview(null);
      setBanner(side === "output" ? "已选输出口，请再点一个输入口。" : "已选输入口，请再点一个输出口。");
      return;
    }
    completeConnection(connectionDraft, nodeId, side);
  }

  function handlePortPointerDown(nodeId: WorkflowNodeId, side: WorkflowPortSide, event: React.PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    connectionPointerHadDraftRef.current = Boolean(connectionDraft);
    const draft = connectionDraft ?? { nodeId, side };
    if (!connectionDraft) beginConnectionDraft(nodeId, side);
    setConnectionPreview({
      nodeId: draft.nodeId,
      side: draft.side,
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
    if (suppressCanvasClickRef.current) {
      suppressCanvasClickRef.current = false;
      return;
    }
    if (!isBlankCanvasEvent(event)) return;
    clearWorkspaceSelection();
  }

  function handleCanvasDoubleClick(event: React.MouseEvent<HTMLElement>) {
    if (!isBlankCanvasEvent(event)) return;

    const position = toCanvasPoint(event.clientX, event.clientY);
    position.x = clamp(position.x, 16, CANVAS_WORLD_WIDTH - 376);
    position.y = clamp(position.y, 16, CANVAS_WORLD_HEIGHT - 520);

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
    const canvas = canvasRootRef.current;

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
      maxX: Math.max(16, (canvas?.clientWidth ?? 1600) - node.box.width - 16),
      maxY: Math.max(16, (canvas?.clientHeight ?? 900) - node.box.height - 16),
      moved: false,
    });
  }

  function startCanvasPan(event: React.PointerEvent<HTMLElement>) {
    if (event.button !== 0 || event.pointerType !== "mouse" || !isBlankCanvasEvent(event)) return;
    const viewport = canvasViewportRef.current;
    if (!viewport) return;

    panMovedRef.current = false;
    setPanDraft({
      startClientX: event.clientX,
      startClientY: event.clientY,
      startScrollLeft: viewport.scrollLeft,
      startScrollTop: viewport.scrollTop,
      moved: false,
    });
  }

  function zoomAroundPoint(nextZoom: number, clientX: number, clientY: number) {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;

    const currentZoom = canvasZoomRef.current;
    const clamped = clamp(Number(nextZoom.toFixed(2)), CANVAS_MIN_ZOOM, CANVAS_MAX_ZOOM);
    if (clamped === currentZoom) return;

    const rect = viewport.getBoundingClientRect();
    const pointerX = clientX - rect.left;
    const pointerY = clientY - rect.top;
    const worldX = (viewport.scrollLeft + pointerX) / currentZoom;
    const worldY = (viewport.scrollTop + pointerY) / currentZoom;

    canvasZoomRef.current = clamped;
    setCanvasZoom(clamped);
    window.requestAnimationFrame(() => {
      viewport.scrollLeft = Math.max(0, worldX * clamped - pointerX);
      viewport.scrollTop = Math.max(0, worldY * clamped - pointerY);
    });
  }

  function changeCanvasZoom(delta: number) {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;

    const rect = viewport.getBoundingClientRect();
    zoomAroundPoint(
      canvasZoomRef.current + delta,
      rect.left + viewport.clientWidth / 2,
      rect.top + viewport.clientHeight / 2
    );
  }

  function resetCanvasZoom() {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    zoomAroundPoint(1, rect.left + viewport.clientWidth / 2, rect.top + viewport.clientHeight / 2);
  }

  function fitCanvas() {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;
    const nextZoom = window.matchMedia("(max-width: 767px)").matches ? 1 : CANVAS_DESKTOP_FIT_ZOOM;

    canvasZoomRef.current = nextZoom;
    setCanvasZoom(nextZoom);
    viewport.scrollTo({
      left: window.matchMedia("(max-width: 767px)").matches ? 440 : 292,
      top: window.matchMedia("(max-width: 767px)").matches ? 72 : 36,
      behavior: "smooth",
    });
  }

  function clearAgentConversation() {
    setAgentMessages([]);
    setAgentPreview(null);
    setAgentSnapshots([]);
    setBanner("已清空 Agent 对话。");
  }

  useEffect(() => {
    canvasZoomRef.current = canvasZoom;
  }, [canvasZoom]);

  useEffect(() => {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;

    function handleWheel(event: WheelEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const currentZoom = canvasZoomRef.current;
      const nextZoom = currentZoom + (event.deltaY < 0 ? CANVAS_ZOOM_STEP : -CANVAS_ZOOM_STEP);
      zoomAroundPoint(nextZoom, event.clientX, event.clientY);
    }

    viewport.addEventListener("wheel", handleWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", handleWheel);
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target;
      const element = target instanceof HTMLElement ? target : null;
      const isTyping = element?.tagName === "INPUT" || element?.tagName === "TEXTAREA" || element?.tagName === "SELECT" || element?.isContentEditable;
      if (isTyping) return;

      if (event.key === "Escape") {
        event.preventDefault();
        if (connectionDraft) {
          setConnectionDraft(null);
          setConnectionPreview(null);
          setBanner("已取消连线。");
        } else if (menuOpen) {
          setMenuOpen(false);
          setMenuAnchorNodeId(null);
          setMenuPosition(null);
          setBanner("已关闭节点菜单。");
        } else {
          clearWorkspaceSelection();
        }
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
    let didMove = draft.moved;

    function handlePointerMove(event: PointerEvent) {
      const zoom = canvasZoomRef.current || 1;
      const dx = (event.clientX - draft.startClientX) / zoom;
      const dy = (event.clientY - draft.startClientY) / zoom;
      const moved = didMove || Math.abs(dx) > 3 || Math.abs(dy) > 3;
      didMove ||= moved;
      const x = clamp(Math.round(draft.startX + dx), 16, draft.maxX);
      const y = clamp(Math.round(draft.startY + dy), 16, draft.maxY);

      setWorkflow((current) => moveWorkflowNode(current, draft.nodeId, { x, y }));
      if (moved !== draft.moved) {
        setDragDraft((current) => (current ? { ...current, moved } : current));
      }
    }

    function handlePointerUp() {
      if (didMove) {
        suppressCanvasClickRef.current = true;
        suppressNodeClickRef.current = true;
        window.setTimeout(() => {
          suppressCanvasClickRef.current = false;
          suppressNodeClickRef.current = false;
        }, 0);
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
    if (!panDraft) return;
    const draft = panDraft;

    function handlePointerMove(event: PointerEvent) {
      const dx = event.clientX - draft.startClientX;
      const dy = event.clientY - draft.startClientY;
      const moved = draft.moved || Math.abs(dx) > 3 || Math.abs(dy) > 3;
      panMovedRef.current ||= moved;
      const viewport = canvasViewportRef.current;

      if (viewport) {
        viewport.scrollLeft = draft.startScrollLeft - dx;
        viewport.scrollTop = draft.startScrollTop - dy;
      }
      if (moved !== draft.moved) {
        setPanDraft((current) => (current ? { ...current, moved } : current));
      }
    }

    function handlePointerUp() {
      if (panMovedRef.current) {
        suppressCanvasClickRef.current = true;
        window.setTimeout(() => {
          suppressCanvasClickRef.current = false;
        }, 0);
        setBanner("已平移画布。");
      }
      setPanDraft(null);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [panDraft]);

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

    function handlePointerUp(event: PointerEvent) {
      suppressCanvasClickRef.current = true;
      suppressNodeClickRef.current = true;
      suppressPortClickRef.current = true;
      window.setTimeout(() => {
        suppressCanvasClickRef.current = false;
        suppressNodeClickRef.current = false;
        suppressPortClickRef.current = false;
      }, 0);
      const port = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>("[data-workflow-port]");

      if (port && connectionDraft) {
        const nodeId = port.dataset.nodeId as WorkflowNodeId | undefined;
        const side = port.dataset.portSide as WorkflowPortSide | undefined;
        if (nodeId && side) {
          if (nodeId === connectionDraft.nodeId && side === connectionDraft.side) {
            setConnectionPreview(null);
            if (connectionPointerHadDraftRef.current) {
              setConnectionDraft(null);
              setBanner("已取消连线。");
            } else {
              setBanner(side === "output" ? "已选输出口，请再点一个输入口。" : "已选输入口，请再点一个输出口。");
            }
            return;
          }
          completeConnection(connectionDraft, nodeId, side);
          return;
        }
      }

      setConnectionPreview(null);
      setConnectionDraft(null);
      setBanner("未连接到端口，已取消连线。");
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [connectionPreview]);

  return (
    <main className="relative h-screen overflow-hidden bg-[#101112] text-[#f2f2f3]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_54%_38%,rgba(80,88,103,0.13),transparent_38%),linear-gradient(180deg,#17191b,#0f1011)]" />

      {persistenceState === "loading" ? (
        <div className="absolute inset-0 z-[90] grid place-items-center bg-[#101112]/92 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 text-[#f1f1f2]">
            <div className="size-10 animate-spin rounded-full border-2 border-white/15 border-t-white/70" />
            <div className="text-sm font-black tracking-[-0.01em]">项目加载中...</div>
            <div className="text-[11px] text-[#777c85]">正在读取本地工作流和资产</div>
          </div>
        </div>
      ) : null}

      <section className="absolute inset-0 z-10">
        <WorkspaceShell
          view={workspaceView}
          onViewChange={(nextView) => { setWorkspaceView(nextView); setMobileLeftOpen(false); setMobileAgentOpen(false); }}
          projectTitle={workflow.title}
          onProjectTitleChange={updateProjectTitle}
          leftOpen={leftOpen}
          agentOpen={agentOpen}
          mobileLeftOpen={mobileLeftOpen}
          mobileAgentOpen={mobileAgentOpen}
          onToggleLeft={() => setLeftOpen((current) => !current)}
          onToggleAgent={() => setAgentOpen((current) => !current)}
          onToggleMobileLeft={() => { setMobileLeftOpen((current) => !current); setMobileAgentOpen(false); }}
          onToggleMobileAgent={() => { setMobileAgentOpen((current) => !current); setMobileLeftOpen(false); }}
          persistenceLabel={persistenceState === "error" ? "保存失败" : persistenceState === "loading" ? "读取中" : "已保存"}
          onExportWorkflow={exportWorkflow}
          onClearCanvas={clearCanvas}
          leftPanel={workspaceView === "workflow" ? <WorkflowSidebar workflow={workflow} library={assetLibrary} selectedNodeId={selectedNodeId} onLocateNode={locateNode} onSendToAgent={focusAgentOnNode} /> : <WorldbookSidebar document={worldbook} selectedId={worldbookSelectedId} query={worldbookQuery} kind={worldbookKind} onSelect={selectWorldbookEntry} onQueryChange={setWorldbookQuery} onKindChange={setWorldbookKind} onCreate={createWorldbookEntry} />}
          agentPanel={<AgentPanel messages={agentMessages} preview={agentPreview} canUndo={agentSnapshots.length > 0} contextTitle={agentTargetTitle} focusToken={agentFocusToken} onSubmit={handleAgentSubmit} onApply={applyAgentPreview} onCancel={() => { setAgentPreview(null); setBanner("已取消 Agent 操作预览。"); }} onClear={clearAgentConversation} onUndo={undoAgentOperation} />}
          canvas={workspaceView === "workflow" ? (
            <div className="absolute inset-0">
              <div ref={canvasViewportRef} className="absolute inset-0 cursor-grab overflow-auto overscroll-contain bg-[#111214] active:cursor-grabbing" data-canvas-viewport onPointerDown={startCanvasPan} onDragOver={(event) => event.preventDefault()} onDrop={handleCanvasDrop}>
                <div className="relative shrink-0" style={{ width: CANVAS_WORLD_WIDTH * canvasZoom, height: CANVAS_WORLD_HEIGHT * canvasZoom }}>
                  <div ref={canvasRootRef} className="relative shrink-0 touch-manipulation bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.04),transparent_42%),radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[size:auto,22px_22px]" style={{ width: CANVAS_WORLD_WIDTH, height: CANVAS_WORLD_HEIGHT, transform: `scale(${canvasZoom})`, transformOrigin: "0 0" }} data-canvas-root onClick={handleBackgroundClick} onDoubleClick={handleCanvasDoubleClick}>
                    <svg className="pointer-events-none absolute inset-0 size-full text-white/10" aria-hidden="true"><WorkflowEdgeLayer edges={visibleEdges} nodesById={nodeMap} selectedEdgeId={selectedEdgeId} selectedNodeId={selectedNodeId} onSelectEdge={selectEdge} /></svg>
                    {connectionPreview ? <svg className="pointer-events-none absolute inset-0 z-20 size-full overflow-visible" aria-hidden="true">{(() => { const node = getWorkflowNode(workflow, connectionPreview.nodeId); if (!node) return null; const path = buildCurve(getPortPoint(node, connectionPreview.side), connectionPreview); return <><path d={path} className="fill-none stroke-violet-400/75" strokeWidth="2" strokeLinecap="round" strokeDasharray="7 7" /><circle cx={connectionPreview.x} cy={connectionPreview.y} r="3.5" fill="rgba(167,139,250,0.95)" /></>; })()}</svg> : null}
                    {visibleNodes.map((node) => <WorkflowNodeCard key={node.id} node={node} selected={selectedNodeId === node.id} connectionDraft={connectionDraft} onSelect={() => selectNode(node.id)} onFocusAgent={() => focusAgentOnNode(node.id, false)} onOpenAdd={() => openMenu(node.id)} onOpenDirector={node.kind === "director" ? () => openDirectorDesk(node.id) : undefined} onPortClick={(side) => handlePortClick(node.id, side)} onPortPointerDown={(side, event) => handlePortPointerDown(node.id, side, event)} onDragStart={(event) => startNodeDrag(node.id, event)} />)}
                    {menuOpen ? <WorkflowNodeMenu anchorLabel={menuAnchorNodeId ? getNodeTitle(workflow, menuAnchorNodeId) : null} position={menuPosition} zoom={canvasZoom} onClose={() => setMenuOpen(false)} onPick={insertNode} /> : null}
                  </div>
                </div>
              </div>
              {isCanvasEmpty ? <EmptyCanvasSkillPicker onPick={insertSkillNode} /> : null}
              <div className="absolute bottom-4 left-4 z-20 flex items-center gap-0.5 rounded-lg border border-[#34363b] bg-[#1d1f22]/95 p-1 shadow-[0_8px_20px_rgba(0,0,0,0.28)] backdrop-blur-xl">
                <button type="button" className="grid size-9 place-items-center rounded-md text-[#f2f2f3] transition hover:bg-[#2b2d31]" onClick={() => openMenu(selectedNodeId)} aria-label="添加节点" title="添加节点"><Plus className="size-4" /></button>
                <span className="mx-1 h-5 w-px bg-[#34363b]" />
                <button type="button" className="grid size-9 place-items-center rounded-md text-[#d2d4d8] transition hover:bg-[#2b2d31] disabled:opacity-40" onClick={() => changeCanvasZoom(-CANVAS_ZOOM_STEP)} disabled={canvasZoom <= CANVAS_MIN_ZOOM} aria-label="缩小画布" title="缩小"><ZoomOut className="size-4" /></button>
                <button type="button" className="min-w-[3.25rem] rounded-md px-1.5 text-center text-[11px] font-bold text-[#d2d4d8] transition hover:bg-[#2b2d31]" onClick={resetCanvasZoom} title="重置缩放" aria-label={`重置缩放，当前 ${Math.round(canvasZoom * 100)}%`}>{Math.round(canvasZoom * 100)}%</button>
                <button type="button" className="grid size-9 place-items-center rounded-md text-[#d2d4d8] transition hover:bg-[#2b2d31] disabled:opacity-40" onClick={() => changeCanvasZoom(CANVAS_ZOOM_STEP)} disabled={canvasZoom >= CANVAS_MAX_ZOOM} aria-label="放大画布" title="放大"><ZoomIn className="size-4" /></button>
                <span className="mx-1 h-5 w-px bg-[#34363b]" />
                <button type="button" className="grid size-9 place-items-center rounded-md text-[#d2d4d8] transition hover:bg-[#2b2d31]" onClick={fitCanvas} aria-label="适配画布" title="适配视图"><Maximize2 className="size-4" /></button>
              </div>
              {showStatusLine ? <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 max-w-[calc(100%-340px)] -translate-x-1/2 truncate rounded-md border border-[#303237] bg-[#1b1d20]/92 px-3 py-1.5 text-center text-[11px] font-semibold text-[#969ba4] shadow-sm backdrop-blur-xl" role="status" aria-live="polite">{statusLine}</div> : null}
            </div>
            {!menuOpen ? (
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
            ) : null}
          ) : <WorldbookEditor document={worldbook} entry={selectedWorldbookEntry} onDocumentChange={(patch) => setWorldbook((current) => ({ ...current, ...patch, updatedAt: new Date().toISOString() }))} onEntryChange={updateWorldbookEntry} onDelete={deleteWorldbookEntry} onCreate={createWorldbookEntry} />}
        />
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
          onReferenceVideo={(video) => receiveDirectorDeskReferenceVideo(directorDesk.nodeId, video)}
          onPanoramaRemoved={() => setBanner("3D 导演台已移除同步场景图，画布节点仍保留输入连线。")}
        />
      ) : null}
    </main>
  );
}

function WorkflowSidebar({
  workflow,
  library,
  selectedNodeId,
  onLocateNode,
  onSendToAgent,
}: {
  workflow: WorkflowDocument;
  library: AssetLibrary;
  selectedNodeId: WorkflowNodeId | null;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
  onSendToAgent: (nodeId: WorkflowNodeId) => void;
}) {
  const [tab, setTab] = useState<"canvas" | "assets">("canvas");
  const [query, setQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const nodes = getWorkflowVisibleNodes(workflow);
  const normalizedQuery = query.trim().toLowerCase();
  const filteredNodes = normalizedQuery ? nodes.filter((node) => node.title.toLowerCase().includes(normalizedQuery) || node.summary.toLowerCase().includes(normalizedQuery)) : nodes;
  const filteredAssets = normalizedQuery ? library.referenceImages.filter((asset) => asset.label.toLowerCase().includes(normalizedQuery) || (asset.notes ?? "").toLowerCase().includes(normalizedQuery)) : library.referenceImages;
  const groupedNodes = workflowNodeTemplates
    .map((template) => ({
      kind: template.kind,
      label: template.label,
      nodes: filteredNodes.filter((node) => node.kind === template.kind),
    }))
    .filter((group) => group.nodes.length > 0);

  return (
    <div className="flex size-full min-h-0 flex-col bg-[#18191b] text-[#f1f1f2]">
      <div className="flex h-10 shrink-0 border-b border-[#2a2c30] px-2">
        <button type="button" className={`flex-1 border-b-2 text-xs font-black ${tab === "canvas" ? "border-white text-white" : "border-transparent text-[#777c85] hover:text-[#d9dadd]"}`} onClick={() => setTab("canvas")}>画布 <span className="ml-1 text-[10px] font-medium text-[#6b7079]">{filteredNodes.length}</span></button>
        <button type="button" className={`flex-1 border-b-2 text-xs font-black ${tab === "assets" ? "border-white text-white" : "border-transparent text-[#777c85] hover:text-[#d9dadd]"}`} onClick={() => setTab("assets")}>资产 <span className="ml-1 text-[10px] font-medium text-[#6b7079]">{filteredAssets.length}</span></button>
      </div>
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-[#2a2c30] px-3">
        <span className="min-w-0 flex-1 truncate text-[11px] font-black text-[#d9dadd]">{tab === "canvas" ? "画布元素" : "个人资产"}</span>
        <label className="flex h-7 w-[min(58%,190px)] items-center gap-1.5 rounded-md border border-[#303237] bg-[#202225] px-2 text-[#777c85] focus-within:border-[#565b64]">
          <Search className="size-3.5 shrink-0" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索" className="min-w-0 flex-1 bg-transparent text-[11px] text-[#e0e1e4] outline-none placeholder:text-[#777c85]" aria-label="搜索画布和资产" />
          {query ? <button type="button" className="grid size-4 place-items-center rounded text-[#777c85] hover:bg-[#303237] hover:text-white" onClick={() => setQuery("")} aria-label="清空搜索"><X className="size-3" /></button> : null}
        </label>
      </div>
      {tab === "canvas" ? (
        <div className="min-h-0 flex-1 overflow-auto p-2">
          {groupedNodes.length > 0 ? groupedNodes.map((group) => {
            const Icon = nodeKindMeta[group.kind].icon;
            return (
              <div key={group.kind} className="mb-2 overflow-hidden rounded-xl border border-[#26282d] bg-[#1b1d20]">
                <button type="button" className="flex w-full items-center justify-between gap-2 border-b border-[#26282d] px-3 py-2 text-left hover:bg-[#202226]" onClick={() => setCollapsedGroups((current) => ({ ...current, [group.kind]: !current[group.kind] }))} aria-expanded={!collapsedGroups[group.kind]}>
                  <span className="flex items-center gap-2 text-[11px] font-black text-[#d9dadd]">
                    <ChevronDown className={`size-3.5 text-[#777c85] transition-transform ${collapsedGroups[group.kind] ? "-rotate-90" : ""}`} />
                    <Icon className="size-3.5 text-[#7dd3fc]" />
                    {group.label}
                  </span>
                  <span className="text-[10px] text-[#777c85]">{group.nodes.length}</span>
                </button>
                {!collapsedGroups[group.kind] ? <div className="divide-y divide-[#26282d]">
                  {group.nodes.map((node) => (
                    <div
                      key={node.id}
                      className={`group flex w-full items-start gap-2 px-3 py-2.5 text-left transition ${selectedNodeId === node.id ? "bg-[#26282d]" : "hover:bg-[#202226]"}`}
                    >
                      <button type="button" className="flex min-w-0 flex-1 items-start gap-2 text-left" onClick={() => onLocateNode(node.id)} title="定位到画布节点">
                        <span className={`mt-1 size-1.5 shrink-0 rounded-full ${nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">].port}`} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-bold text-[#f1f1f2]">{node.title}</span>
                          <span className="mt-0.5 block truncate text-[10px] text-[#777c85]">{node.summary}</span>
                        </span>
                      </button>
                      <button type="button" className="grid size-6 shrink-0 place-items-center rounded-md text-[#777c85] opacity-70 transition hover:bg-[#303237] hover:text-white group-hover:opacity-100 focus-visible:opacity-100" onClick={() => onSendToAgent(node.id)} aria-label={`将 ${node.title} 发送给 Agent`} title="发送给 Agent">
                        <Bot className="size-3.5" />
                      </button>
                      <span className="shrink-0 pt-0.5 text-[10px] text-[#777c85]">{getCompactNodeLabel(node.kind as Exclude<WorkflowNodeKind, "start" | "end">)}</span>
                    </div>
                  ))}
                </div> : null}
              </div>
            );
          }) : <div className="p-4 text-center text-xs text-[#777c85]">{normalizedQuery ? "暂无匹配节点" : "画布暂无节点"}</div>}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto p-2">
          <div className="px-2 py-2 text-[10px] leading-4 text-[#777c85]">拖入画布即可创建节点</div>
          {filteredAssets.map((asset) => <div key={asset.id} draggable className="flex cursor-grab items-center gap-2 border-b border-[#27292d] px-2 py-2.5 active:cursor-grabbing" onDragStart={(event) => { event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("application/x-zhiying-asset", asset.id); }}><span className={`grid size-8 shrink-0 place-items-center rounded-md text-[10px] font-black ${asset.role === "scene-background" ? "bg-[#17362d] text-[#93e9bf]" : asset.role === "style" ? "bg-[#3b2b12] text-[#f7d995]" : "bg-[#15383d] text-[#8debf2]"}`}>{asset.role === "scene-background" ? "景" : asset.role === "style" ? "风" : "图"}</span><span className="min-w-0"><span className="block truncate text-xs font-bold text-[#d9dadd]">{asset.label}</span><span className="mt-0.5 block truncate text-[10px] text-[#777c85]">{asset.notes}</span></span></div>)}
          {filteredAssets.length === 0 ? <div className="p-4 text-center text-xs text-[#777c85]">暂无匹配资产</div> : null}
        </div>
      )}
      <div className="flex h-8 shrink-0 items-center justify-between border-t border-[#2a2c30] px-3 text-[10px] text-[#777c85]">
        <span>{tab === "canvas" ? "画布元素" : "个人资产"}</span>
        <span>{tab === "canvas" ? filteredNodes.length : filteredAssets.length} 项</span>
      </div>
    </div>
  );
}

function EmptyCanvasSkillPicker({ onPick }: { onPick: (kind: Exclude<WorkflowNodeKind, "start" | "end">) => void }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-6">
      <div className="pointer-events-auto w-full max-w-3xl">
        <div className="mb-7 text-center">
          <div className="text-sm font-black text-[#d9dadd]">双击画布自由生成节点</div>
          <div className="mt-1 text-xs text-[#777c85]">或选一个 Skill，让创作更快一步</div>
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          {emptyCanvasSkills.map((skill) => {
            const meta = nodeKindMeta[skill.kind];
            const Icon = meta.icon;
            return (
              <button
                key={skill.kind}
                type="button"
                className="group overflow-hidden rounded-xl border border-[#303237] bg-[#1b1d20]/92 text-left shadow-[0_12px_32px_rgba(0,0,0,0.24)] transition hover:border-[#555a63] hover:bg-[#22252a]"
                onClick={() => onPick(skill.kind)}
              >
                <div className={`h-16 bg-gradient-to-br ${meta.preview} opacity-90 transition group-hover:opacity-100`} />
                <div className="p-3">
                  <div className="flex items-center gap-2 text-xs font-black text-[#f1f1f2]">
                    <Icon className="size-4 text-[#d9dadd]" />
                    {skill.title}
                  </div>
                  <div className="mt-1 truncate text-[11px] text-[#858a93]">{skill.note}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function WorkflowNodeMenu({
  anchorLabel,
  position,
  zoom,
  onClose,
  onPick,
}: {
  anchorLabel: string | null;
  position: WorkflowPoint | null;
  zoom: number;
  onClose: () => void;
  onPick: (kind: Exclude<WorkflowNodeKind, "start" | "end">) => void;
}) {
  const menuStyle = position ? { left: position.x, top: position.y } : { left: 98, top: "30%" };
  return (
    <div
      className="absolute z-50 w-[300px] overflow-hidden rounded-[10px] border border-[#3b3e44] bg-[#1b1d20]/98 text-[#f1f1f2] shadow-[0_18px_48px_rgba(0,0,0,0.42)] backdrop-blur-xl"
      data-menu
      style={{ ...menuStyle, transform: `scale(${1 / zoom})`, transformOrigin: "0 0" }}
    >
      <div className="border-b border-[#2d3035] px-3.5 py-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[13px] font-black tracking-[-0.01em] text-[#f1f1f2]">添加节点</div>
            <p className="mt-1 text-[11px] leading-4 text-[#858a93]">{anchorLabel ? `接在 ${anchorLabel} 后面` : "选择创作能力放入画布"}</p>
          </div>
          <button type="button" className="grid size-7 place-items-center rounded-md text-[#777c85] transition hover:bg-[#303237] hover:text-white" onClick={onClose} aria-label="关闭节点菜单" title="关闭">
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="max-h-[390px] space-y-0.5 overflow-auto p-1.5">
        {workflowNodeTemplates.map((template) => {
          const Icon = getTemplateIcon(template.kind);
          return (
            <button
              type="button"
              key={template.kind}
              onClick={() => onPick(template.kind)}
              className="group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition duration-150 hover:bg-[#292c31] focus-visible:bg-[#292c31] focus-visible:outline-none"
            >
              <span className={`grid size-7 shrink-0 place-items-center rounded-md ${getTemplateSwatch(template.kind)} text-white`}>
                <Icon className="size-3.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-[#e0e1e4]">{template.label}</span>
                <span className="mt-0.5 block truncate text-[10px] leading-4 text-[#777c85]">{template.menuHint}</span>
              </span>
              <Plus className="size-3.5 text-[#5f646d] transition group-hover:text-[#f1f1f2]" />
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
  onFocusAgent,
  onOpenAdd,
  onOpenDirector,
  onPortClick,
  onPortPointerDown,
  onDragStart,
}: {
  node: WorkflowNode;
  selected: boolean;
  connectionDraft: ConnectionDraft | null;
  onSelect: () => void;
  onFocusAgent: () => void;
  onOpenAdd: () => void;
  onOpenDirector?: () => void;
  onPortClick: (side: WorkflowPortSide) => void;
  onPortPointerDown: (side: WorkflowPortSide, event: React.PointerEvent<HTMLButtonElement>) => void;
  onDragStart: (event: React.PointerEvent<HTMLElement>) => void;
}) {
  const template = getWorkflowNodeTemplate(node.kind as Exclude<WorkflowNodeKind, "start" | "end">);
  if (!template) return null;

  const meta = nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">];
  const busy = node.status === "generating";

  return (
    <article
      className={`absolute flex cursor-grab select-none flex-col overflow-visible rounded-[10px] border p-2 text-left shadow-[0_10px_24px_rgba(0,0,0,0.24)] backdrop-blur-sm transition duration-150 hover:border-[#4a4d54] active:cursor-grabbing ${selected ? `z-30 ${meta.selected}` : `z-10 ${meta.shell}`}`}
      style={{ left: node.box.x, top: node.box.y, width: node.box.width, height: node.box.height }}
      data-node-card
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onSelect}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onFocusAgent();
      }}
      onPointerDown={onDragStart}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className={`grid size-[18px] shrink-0 place-items-center rounded-[6px] ${meta.port} text-white`}>
            <meta.icon className="size-3 text-white" />
          </span>
          <div className="truncate text-xs font-semibold leading-4 text-[#e4e5e7]">{node.title}</div>
        </div>
        {onOpenDirector ? <button type="button" className="relative grid size-5 shrink-0 place-items-center rounded-md text-[#777c85] transition after:absolute after:-inset-2 hover:bg-[#303237] hover:text-white" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onOpenDirector(); }} aria-label={`打开 ${node.title}`} title="打开 3D 导演台"><Box className="size-3" /></button> : null}
        <button
           type="button"
           className="relative grid size-5 shrink-0 place-items-center rounded-md text-[#777c85] transition after:absolute after:-inset-2 hover:bg-[#303237] hover:text-white"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onOpenAdd();
          }}
          aria-label={`给 ${node.title} 添加后续节点`}
        >
          <Plus className="size-3.5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden rounded-[8px] border border-[#303237] bg-[#191b1e]">
        {renderMiniPreview(node, meta.preview)}
      </div>

      <div className="mt-1.5 flex items-center justify-between px-0.5 text-[10px] leading-3 text-zinc-400">
         <span className="text-[#858a93]">{busy ? "生成中" : getCompactNodeLabel(node.kind as Exclude<WorkflowNodeKind, "start" | "end">)}</span>
         <span className="text-[#858a93]">{connectionDraft?.nodeId === node.id ? "连线中" : node.metrics[0]?.value ?? ""}</span>
      </div>

      <PortButton
        nodeId={node.id}
        side="input"
        active={connectionDraft?.nodeId === node.id && connectionDraft.side === "input"}
        onPointerDown={(event) => onPortPointerDown("input", event)}
        onClick={(event) => {
          event.stopPropagation();
          onPortClick("input");
        }}
      />
      <PortButton
        nodeId={node.id}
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
  nodeId,
  side,
  active,
  onPointerDown,
  onClick,
}: {
  nodeId: WorkflowNodeId;
  side: WorkflowPortSide;
  active: boolean;
  onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const isInput = side === "input";

  return (
    <button
      type="button"
      data-workflow-port
      data-node-id={nodeId}
      data-port-side={side}
      className={`absolute top-1/2 z-20 grid size-4 touch-none -translate-y-1/2 place-items-center rounded-full border transition duration-150 after:absolute after:-inset-2.5 ${
        isInput ? "-left-2" : "-right-2"
      } ${
        active
          ? "border-violet-300 bg-violet-400 text-white shadow-[0_0_0_4px_rgba(167,139,250,0.13)]"
          : "border-[#d7d9de] bg-[#f1f2f4] text-[#777c85] shadow-[0_1px_5px_rgba(0,0,0,0.22)] hover:border-violet-300 hover:bg-white hover:text-violet-500"
      }`}
      aria-label={isInput ? "连接输入口" : "连接输出口"}
      title={isInput ? "输入口" : "输出口"}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      <span className={`size-1 rounded-full ${active ? "bg-white" : "bg-[#777c85]"}`} />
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
            <path
              d={buildCurve(sourcePoint, targetPoint)}
              fill="none"
              stroke="transparent"
              strokeWidth={32}
              pointerEvents="stroke"
              data-workflow-edge={edge.id}
              onClick={(event) => {
                event.stopPropagation();
                onSelectEdge(edge.id);
              }}
              onDoubleClick={(event) => event.stopPropagation()}
            />
            <path
              d={buildCurve(sourcePoint, targetPoint)}
              fill="none"
              stroke={selected ? "rgba(124,58,237,0.86)" : theme.stroke}
              strokeWidth={selected ? 2.2 : 0.9}
              strokeLinecap="round"
              strokeDasharray={selected ? "9 8" : "0"}
              opacity={selected ? 0.95 : 0.36}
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
    return null;
  }

  if (selectedEdge) {
    return (
      <aside className="absolute bottom-3 left-3 right-3 z-40 max-h-[52vh] overflow-auto rounded-[20px] border border-white/80 bg-white/96 text-zinc-900 shadow-[0_18px_50px_rgba(31,35,40,0.16)] backdrop-blur-2xl xl:bottom-4 xl:left-auto xl:right-4 xl:top-4 xl:max-h-none xl:w-[360px]">
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
          <div>
            <div className="text-sm font-black">连线 · {describeWorkflowEdgeKind(selectedEdge.kind)}</div>
            <p className="mt-1 text-xs text-zinc-500">{selectedEdge.note}</p>
          </div>
          <button className="grid size-9 place-items-center rounded-full bg-zinc-100 text-zinc-500 transition hover:bg-zinc-200" onClick={onClearSelection}>
            <X className="size-4" />
          </button>
        </div>
        <div className="grid gap-2 p-4 text-sm sm:grid-cols-2 xl:grid-cols-1">
          <DrawerParam label="源节点" value={`${getNodeTitle(selectedEdge.source.nodeId)} · output`} />
          <DrawerParam label="目标节点" value={`${getNodeTitle(selectedEdge.target.nodeId)} · input`} />
          <div className="flex gap-2 sm:col-span-2 xl:col-span-1">
            <button className="h-10 flex-1 rounded-lg bg-zinc-950 px-4 font-black text-white" onClick={onReconnectSelectedEdge}>重连</button>
            <button className="h-10 flex-1 rounded-lg border border-zinc-200 px-4 font-black text-zinc-700" onClick={onDeleteSelection}>删除</button>
          </div>
        </div>
      </aside>
    );
  }

  if (!selectedNode) return null;

  const mainText = selectedNode.detail || selectedNode.summary || workflow.prompt;
  const thumbAssets = referenceAssets;
  const directorReferenceCount = selectedNode.kind === "video" ? Number(selectedNode.config.directorReferenceCount ?? 0) : 0;
  const hasDirectorReference = directorReferenceCount > 0 || Boolean(selectedNode.directorReferenceVideo);
  const inspectorParams = getInspectorParams(selectedNode, selectedConnections);

  return (
    <aside className="absolute bottom-3 left-3 right-3 z-40 flex max-h-[58vh] flex-col overflow-hidden rounded-[20px] border border-white/80 bg-white/96 text-zinc-900 shadow-[0_18px_50px_rgba(31,35,40,0.16)] backdrop-blur-2xl xl:bottom-4 xl:left-auto xl:right-4 xl:top-4 xl:max-h-none xl:w-[360px]">
      <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`size-2 rounded-full ${nodeKindMeta[selectedNode.kind as Exclude<WorkflowNodeKind, "start" | "end">].port}`} />
            <h2 className="truncate text-sm font-black">{selectedNode.title}</h2>
          </div>
          <p className="mt-1 truncate text-xs text-zinc-500">{selectedNode.subtitle}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button className="grid size-8 place-items-center rounded-lg text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600" onClick={onDeleteSelection} aria-label="删除节点">
            <Trash2 className="size-4" />
          </button>
          <button className="grid size-8 place-items-center rounded-lg bg-zinc-100 text-zinc-500 transition hover:bg-zinc-200" onClick={onClearSelection} aria-label="关闭参数抽屉">
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="flex border-b border-zinc-100 px-2">
        {tabs.map((tab) => (
          <button
            key={tab}
            className={`h-10 flex-1 border-b-2 text-xs font-bold transition ${inspectorTab === tab ? "border-zinc-950 text-zinc-950" : "border-transparent text-zinc-400 hover:text-zinc-700"}`}
            onClick={() => onChangeTab(tab)}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {inspectorTab === "生成参数" ? (
          <div className="space-y-4">
            <div className="text-[13px] leading-6 text-zinc-700">
              <p className="font-semibold text-zinc-950">{mainText}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {inspectorParams.map((param) => (
                <DrawerParam key={param.label} label={param.label} value={param.value} />
              ))}
            </div>
            {selectedNode.kind === "director" ? (
              <DirectorNodeHandoff
                node={selectedNode}
                context={buildDirectorDeskContext(workflow, selectedNode.id)}
                onOpen={() => onOpenDirector(selectedNode.id)}
              />
            ) : null}
            {hasDirectorReference ? <VideoDirectorReferenceStrip node={selectedNode} /> : null}
          </div>
        ) : null}

        {inspectorTab === "参考资产" ? (
          thumbAssets.length > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              {thumbAssets.map((asset) => (
                <div key={asset.src} className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
                  <img src={asset.src} alt={asset.title} className="aspect-video w-full object-cover" />
                  <div className="p-2">
                    <div className="truncate text-xs font-bold text-zinc-900">{asset.title}</div>
                    <div className="mt-0.5 truncate text-[11px] text-zinc-500">{asset.meta}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid min-h-36 place-items-center rounded-xl border border-dashed border-zinc-200 text-xs text-zinc-400">暂无参考资产</div>
          )
        ) : null}

        {inspectorTab === "快选结果" ? (
          <div className="space-y-3">
            <div className="h-44 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100">
              {renderPreview(selectedNode, nodeKindMeta[selectedNode.kind as Exclude<WorkflowNodeKind, "start" | "end">].preview)}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {selectedNode.metrics.map((metric) => (
                <DrawerParam key={metric.label} label={metric.label} value={metric.value} />
              ))}
            </div>
          </div>
        ) : null}

        {workflowJsonOpen ? (
          <pre className="mt-4 max-h-[160px] overflow-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-[10px] leading-5 text-zinc-600">
            {workflowJson}
          </pre>
        ) : null}
      </div>

      <div className="flex items-center gap-2 border-t border-zinc-100 p-3">
        <button className="grid size-9 shrink-0 place-items-center rounded-lg text-zinc-500 transition hover:bg-zinc-100" onClick={onToggleJson} title="展开 workflow JSON">
          <Plus className="size-4" />
        </button>
        <button className="grid size-9 shrink-0 place-items-center rounded-lg text-zinc-500 transition hover:bg-zinc-100" onClick={onCopyJson} title="复制 workflow JSON">
          <Copy className="size-4" />
        </button>
        {selectedNode.kind === "director" ? (
          <button className="h-9 flex-1 rounded-lg bg-zinc-950 px-4 text-sm font-black text-white hover:bg-zinc-800" onClick={() => onOpenDirector(selectedNode.id)}>
            进入导演台
          </button>
        ) : (
          <>
            <button className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg bg-zinc-950 px-4 text-sm font-black text-white shadow-sm transition hover:bg-zinc-800" onClick={onGenerateCandidates}>
              <Sparkles className="size-4" /> {hasDirectorReference ? "带 3D 参考生成" : selectedNode.kind === "video" ? "生成" : "生成候选"}
            </button>
            <button className="grid size-9 shrink-0 place-items-center rounded-lg border border-zinc-200 text-zinc-700 transition hover:bg-zinc-100" onClick={onQuickAccept} aria-label="快速采用">
              <MoveRight className="size-4" />
            </button>
          </>
        )}
      </div>
      <div className="sr-only" aria-live="polite">{inspectorTab} · {selectedLabel} · {statusLine}</div>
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
  onReferenceVideo,
  onPanoramaRemoved,
}: {
  nodeId: WorkflowNodeId;
  ready: boolean;
  captures: DirectorDeskCapture[];
  context: DirectorDeskContext;
  onReady: () => void;
  onClose: () => void;
  onCaptures: (captures: DirectorDeskCapture[]) => void;
  onReferenceVideo: (video: DirectorDeskReferenceVideo) => void;
  onPanoramaRemoved: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const embeddedCaptureFingerprintRef = useRef("");
  const directorUrl = `/director-desk/index.html?theme=dark&instanceId=${encodeURIComponent(nodeId)}`;

  useEffect(() => {
    function syncEmbeddedCaptures() {
      const document = iframeRef.current?.contentDocument;
      if (!document) return;

      const captures = Array.from(document.querySelectorAll<HTMLImageElement>('img[alt$="缩略图"]'))
        .map((image, index) => {
          const dataUrl = image.currentSrc || image.src;
          const label = image.alt.replace(/\s*缩略图$/u, "").trim();
          return {
            dataUrl,
            fileName: `${label || `director-desk-capture-${index + 1}`}.png`,
          };
        })
        .filter((capture) => capture.dataUrl.startsWith("data:image/"));
      const fingerprint = captures.map((capture) => `${capture.fileName}:${capture.dataUrl.length}`).join("|");

      if (!fingerprint || fingerprint === embeddedCaptureFingerprintRef.current) return;
      embeddedCaptureFingerprintRef.current = fingerprint;
      onCaptures(captures);
    }

    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;

      if (event.data?.type === "storyai:director-desk-ready") {
        onReady();
        sendDirectorDeskContext(iframeRef.current, nodeId, context);
        window.setTimeout(syncEmbeddedCaptures, 160);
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
        const nextCaptures: DirectorDeskCapture[] = rawCaptures
          .map((capture: { dataUrl?: unknown; fileName?: unknown }, index: number) => ({
            dataUrl: typeof capture.dataUrl === "string" ? capture.dataUrl : "",
            fileName: typeof capture.fileName === "string" ? capture.fileName : `director-desk-capture-${index + 1}.png`,
          }))
          .filter((capture: DirectorDeskCapture) => capture.dataUrl.startsWith("data:image/"));

        embeddedCaptureFingerprintRef.current = nextCaptures.map((capture) => `${capture.fileName}:${capture.dataUrl.length}`).join("|");
        onCaptures(nextCaptures);
        return;
      }

      if (event.data?.type === "storyai:director-desk-reference-video-sent") {
        const payload = event.data.payload ?? {};
        const blob = payload.video;
        if (!(blob instanceof Blob) || !blob.type.startsWith("video/") || blob.size === 0) return;
        const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
        const cameraPath = Array.isArray(payload.cameraPath) ? payload.cameraPath : [];
        onReferenceVideo({
          blob,
          url: URL.createObjectURL(blob),
          fileName: typeof payload.fileName === "string" ? payload.fileName : "director-reference.webm",
          mimeType: blob.type,
          durationMs: number(payload.durationMs),
          fps: number(payload.fps),
          width: number(payload.width),
          height: number(payload.height),
          cameraPath,
          availableInSession: true,
        });
      }
    }

    window.addEventListener("message", handleMessage);
    const captureSyncTimer = window.setInterval(syncEmbeddedCaptures, 750);
    return () => {
      window.clearInterval(captureSyncTimer);
      window.removeEventListener("message", handleMessage);
    };
  }, [context, nodeId, onCaptures, onClose, onPanoramaRemoved, onReady, onReferenceVideo]);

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
  const video = node.directorReferenceVideo;

  return (
    <div className="mx-5 mb-4 rounded-[20px] border border-violet-100 bg-violet-50/70 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-black text-violet-950">{video ? "3D 运镜参考" : "3D 参考帧"}</div>
          <p className="mt-1 text-xs leading-5 text-violet-700">
            {video
              ? `${Math.round(video.durationMs / 100) / 10}s · ${video.width}×${video.height} · ${video.cameraPath.length} 个机位`
              : `来自 ${source} · ${files.length} 张`}
          </p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-black text-violet-700">
          {video?.availableInSession ? "当前会话可用" : video ? "需重新导出" : "已接入"}
        </span>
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

function getInspectorParams(
  node: WorkflowNode,
  connections: { incoming: WorkflowEdge[]; outgoing: WorkflowEdge[] } | null
) {
  const params = node.metrics.slice(0, 2).map((metric) => ({ label: metric.label, value: metric.value }));
  params.push(
    { label: "输入", value: String(connections?.incoming.length ?? 0) },
    { label: "输出", value: String(connections?.outgoing.length ?? 0) }
  );

  if (typeof node.config.targetSeconds === "number") {
    params.push({ label: "时长", value: `${node.config.targetSeconds}s` });
  }

  if (node.kind === "director") {
    if (!params.some((param) => param.label === "参考帧")) {
      params.push({ label: "参考帧", value: String(node.config.captureCount ?? 0) });
    }
  }

  if (node.kind === "video") {
    if (!params.some((param) => param.label === "3D 参考")) {
      params.push({ label: "3D 参考", value: String(node.config.directorReferenceCount ?? 0) });
    }
  }

  return params.slice(0, 6);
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

  return assets.slice(0, 4);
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

function findFallbackSelectedNodeId(workflow: WorkflowDocument, removedNodeId: WorkflowNodeId) {
  return workflow.nodes.find((node) => node.id !== removedNodeId && isRenderableNode(node))?.id ?? null;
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
        x: clamp(Math.round(origin.x + 24), 16, CANVAS_WORLD_WIDTH - template.box.width),
        y: clamp(Math.round(origin.y + 24), 16, CANVAS_WORLD_HEIGHT - template.box.height),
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
    x: Math.max(80, Math.min(offsetX, CANVAS_WORLD_WIDTH - template.box.width - 80)),
    y: Math.max(72, Math.min(offsetY, CANVAS_WORLD_HEIGHT - template.box.height)),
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
      <div className="grid size-full grid-cols-3 gap-1 bg-[#191b1e] p-1">
        {[0, 1, 2].map((index) => (
          <div key={index} className={`size-full min-w-0 rounded-[6px] bg-gradient-to-br ${previewTone} ${index === 1 ? "brightness-125" : ""}`} />
        ))}
      </div>
    );
  }

  if (node.preview.kind === "image" || node.preview.kind === "stack") {
    return <div className={`relative grid size-full place-items-center overflow-hidden bg-gradient-to-br ${previewTone} text-[10px] font-semibold text-white/45`}><div className="absolute inset-0 bg-[radial-gradient(circle_at_68%_24%,rgba(255,255,255,0.22),transparent_18%),linear-gradient(125deg,transparent_45%,rgba(255,255,255,0.10)_46%,transparent_48%)]" /><span className="relative">{primaryAsset ? "参考图" : "上传参考"}</span></div>;
  }

  if (node.preview.kind === "video") {
    return (
      <div className={`relative size-full overflow-hidden bg-gradient-to-br ${previewTone}`}>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_60%_26%,rgba(255,255,255,0.24),transparent_16%),linear-gradient(135deg,transparent_40%,rgba(10,10,12,0.46)_41%,transparent_43%)]" />
        <span className="absolute inset-0 grid place-items-center bg-black/12 text-white/75">
          <Film className="size-5 drop-shadow" />
        </span>
      </div>
    );
  }

  return (
    <div className={`flex size-full flex-col justify-between bg-gradient-to-br ${previewTone} p-2.5`}>
      <p className="line-clamp-3 text-[11px] leading-[17px] text-white/72">{node.preview.text ?? node.summary}</p>
      <span className="text-[9px] font-black uppercase tracking-[0.12em] text-white/36">{node.preview.caption}</span>
    </div>
  );
}


