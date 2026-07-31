"use client";

import {
  Box,
  Boxes,
  Bot,
  Clapperboard,
  FileText,
  Film,
  ImageIcon,
  Maximize2,
  Music,
  Plus,
  Search,
  Sparkles,
  Type,
  UserRound,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { type ComponentType, useEffect, useMemo, useRef, useState } from "react";

import {
  addWorkflowNode,
  appendDirectorVideoExport,
  createEmptyWorkflow,
  connectWorkflowNodes,
  createTextNodeContent,
  getWorkflowEdge,
  getWorkflowNode,
  getWorkflowNodeEdges,
  getWorkflowNodeTemplate,
  getWorkflowVisibleEdges,
  getWorkflowVisibleNodes,
  getRichTextDocument,
  getTextContentPlainText,
  loadWorkflow,
  normalizeDirectorRoute,
  removeWorkflowEdge,
  removeWorkflowNode,
  saveWorkflow,
  serializeWorkflow,
  workflowNodeTemplates,
  type NodeGroup,
  type TryActionKind,
  type WorkflowDocument,
  type DirectorProjectSnapshot,
  type DirectorReferenceVideoMeta,
  type WorkflowEdge,
  type WorkflowEdgeId,
  type WorkflowEdgeKind,
  type WorkflowNode,
  type WorkflowNodeId,
  type WorkflowNodeKind,
  type WorkflowPortSide,
  type WorkflowPoint,
  type NodeContent,
} from "@/lib/zhiying/workflow-model";
import type { Route } from "@/lib/zhiying/route-editor";
import { api } from "@/lib/auth/auth-client";
import { m1SeedAssetLibrary } from "@/lib/zhiying/asset-fixtures";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import {
  formatLaunchAgentNote,
  formatLaunchBanner,
  type CanvasLaunchParams,
} from "@/lib/zhiying/launch-params";
import { buildOpeningDraft } from "@/lib/zhiying/opening-draft";
import {
  createCanvasProject,
  isWorkspaceConflict,
  isWorkspaceMissing,
  loadProjectWorkspace,
  saveProjectWorkspace,
} from "@/lib/zhiying/project-workspace-api";
import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import type { AskUserPending } from "@/lib/zhiying/studio-agent/client";
import { AgentPanel, type AgentMentionItem } from "@/components/agent/agent-panel";
import { createAgentPreview, operationsFromGenerationIntents, previewFromBackendWorkspaceOps, type AgentMessage, type AgentOperation, type AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AgentAssistantContent, AgentGenerationTask, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { NodeDetailDrawer } from "@/components/canvas/node-detail-drawer";
import { CanvasContextMenu, type ContextMenuItem } from "@/components/canvas/canvas-context-menu";
import { NodeLocalComposer, isLocalComposerNode } from "@/components/canvas/node-local-composer";
import { RichTextEditorDialog } from "@/components/canvas/rich-text-editor";
import { WorkspaceShell, type WorkspaceView } from "@/components/create/workspace-shell";
import { WorldbookEditor, WorldbookSidebar } from "@/components/worldbook/worldbook-panel";
import { createDefaultWorldbook, loadWorldbook, saveWorldbook, type WorldbookDocument, type WorldbookEntry, type WorldbookEntryKind } from "@/lib/zhiying/worldbook-model";
import {
  applyWorkspaceOps,
  cloneWorkspaceSnapshot,
  type WorkspaceOp,
  type WorkspaceSnapshot,
} from "@/lib/zhiying/workspace-ops";

type PersistenceState = "loading" | "resolving" | "saving" | "saved" | "offline" | "conflict" | "error";

function getPersistenceLabel(state: PersistenceState) {
  switch (state) {
    case "loading": return "读取中";
    case "resolving": return "读取远端";
    case "saving": return "保存中";
    case "saved": return "已保存";
    case "offline": return "本地副本";
    case "conflict": return "保存冲突";
    case "error": return "保存失败";
  }
}

function workspaceFingerprintOf(workflow: WorkflowDocument, worldbook: WorldbookDocument) {
  return `${serializeWorkflow(workflow)}\u0000${JSON.stringify(worldbook)}`;
}

function isWorkspaceTransportError(error: unknown) {
  return typeof (error as { status?: unknown } | null)?.status !== "number";
}

function canvasProjectTitle(prompt: string) {
  const title = prompt.replace(/\s+/gu, " ").trim();
  if (!title) return "未命名项目";
  return title.length <= 40 ? title : `${title.slice(0, 39)}...`;
}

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

type DirectorDeskReferenceVideo = Omit<DirectorReferenceVideoMeta, "availableInSession" | "videoUrl"> & {
  exportId: string;
  blob: Blob;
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
  route?: Route;
  project?: DirectorProjectSnapshot;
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
};

type DirectorDeskExportReceipt = {
  exportId: string;
  ok: boolean;
  message: string;
};

type StorageUploadResponse = {
  ok?: boolean;
  url?: unknown;
  error?: unknown;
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
const NODE_MENU_VISUAL_HEIGHT = 404;

const nodeKindMeta = {
  character: { label: "角色", icon: UserRound, port: "bg-[#35c6d8]", badge: "border-[#215d66] bg-[#15383d] text-[#8debf2]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#53d7e3] ring-2 ring-[#35c6d8]/20", preview: "from-[#15383d] to-[#202225]" },
  scene: { label: "场景", icon: Boxes, port: "bg-[#4ac994]", badge: "border-[#245b48] bg-[#17362d] text-[#93e9bf]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#55d7a3] ring-2 ring-[#4ac994]/20", preview: "from-[#17362d] to-[#202225]" },
  shot: { label: "分镜", icon: Clapperboard, port: "bg-[#9a7cf5]", badge: "border-[#514078] bg-[#2b2146] text-[#c9baff]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#ae98ff] ring-2 ring-[#9a7cf5]/20", preview: "from-[#2b2146] to-[#202225]" },
  image: { label: "图片", icon: ImageIcon, port: "bg-[#e7ad3c]", badge: "border-[#6d5224] bg-[#3b2b12] text-[#f7d995]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#f0c65f] ring-2 ring-[#e7ad3c]/20", preview: "from-[#3b2b12] to-[#202225]" },
  director: { label: "3D", icon: Box, port: "bg-[#9ca3af]", badge: "border-[#4b5058] bg-[#2b2e33] text-[#d9dde3]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#c6cbd2] ring-2 ring-white/10", preview: "from-[#2b2e33] to-[#202225]" },
  video: { label: "视频", icon: Film, port: "bg-[#a875f4]", badge: "border-[#5b3d86] bg-[#34224d] text-[#d6b8ff]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#bd8cff] ring-2 ring-[#a875f4]/20", preview: "from-[#34224d] to-[#202225]" },
  script: { label: "思考", icon: Type, port: "bg-[#9298a3]", badge: "border-[#444951] bg-[#292c31] text-[#d1d4da]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#b5bac4] ring-2 ring-[#9298a3]/20", preview: "from-[#292c31] to-[#202225]" },
  text: { label: "文本", icon: FileText, port: "bg-[#7dd3fc]", badge: "border-[#3a5a73] bg-[#1e3a4a] text-[#bae6fd]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#7dd3fc] ring-2 ring-[#7dd3fc]/20", preview: "from-[#1e3a4a] to-[#202225]" },
  audio: { label: "音频", icon: Volume2, port: "bg-[#f472b6]", badge: "border-[#6d3a58] bg-[#3d2235] text-[#fbbacf]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#f472b6] ring-2 ring-[#f472b6]/20", preview: "from-[#3d2235] to-[#202225]" },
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
  reference:  { stroke: "rgba(56,189,248,0.45)",  badge: "border-sky-200 bg-sky-50 text-sky-600" },
  continuity: { stroke: "rgba(56,189,248,0.75)",  badge: "border-sky-300 bg-sky-100 text-sky-700" },
  compose:    { stroke: "rgba(56,189,248,0.40)",  badge: "border-sky-200 bg-sky-50 text-sky-500" },
  result:     { stroke: "rgba(56,189,248,0.70)",  badge: "border-sky-300 bg-sky-100 text-sky-700" },
} satisfies Record<WorkflowEdgeKind, { stroke: string; badge: string }>;

export function CreateFlow({ launch }: { launch: CanvasLaunchParams }) {
  const requestKey = launch.projectId ? `project:${launch.projectId}` : `new:${launch.prompt}`;
  const [resolvedProject, setResolvedProject] = useState({ key: requestKey, projectId: launch.projectId });
  const [projectCreationError, setProjectCreationError] = useState(false);
  const [creationAttempt, setCreationAttempt] = useState(0);
  const projectCreationRef = useRef<{ key: string; promise: ReturnType<typeof createCanvasProject> } | null>(null);
  const projectId = resolvedProject.key === requestKey ? resolvedProject.projectId : null;

  useEffect(() => {
    if (launch.projectId) {
      setResolvedProject({ key: requestKey, projectId: launch.projectId });
      setProjectCreationError(false);
      return;
    }

    let cancelled = false;
    setProjectCreationError(false);
    const pending = projectCreationRef.current?.key === requestKey
      ? projectCreationRef.current.promise
      : createCanvasProject(canvasProjectTitle(launch.prompt));
    projectCreationRef.current = { key: requestKey, promise: pending };

    void pending
      .then((project) => {
        if (cancelled) return;
        const url = new URL(window.location.href);
        url.searchParams.set("projectId", project.projectId);
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
        setResolvedProject({ key: requestKey, projectId: project.projectId });
      })
      .catch(() => {
        if (cancelled) return;
        projectCreationRef.current = null;
        setProjectCreationError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [creationAttempt, launch.projectId, launch.prompt, requestKey]);

  if (!projectId) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#101112] px-5 text-[#f2f2f3]">
        <div className="flex max-w-sm flex-col items-center gap-3 text-center">
          {projectCreationError ? (
            <>
              <p className="text-sm font-bold">项目创建失败，画布尚未开始保存。</p>
              <button type="button" className="h-9 rounded-md bg-white px-4 text-sm font-bold text-[#17181a] hover:bg-zinc-100" onClick={() => setCreationAttempt((value) => value + 1)}>重试</button>
            </>
          ) : (
            <>
              <div className="size-8 animate-spin rounded-full border-2 border-white/15 border-t-white/70" />
              <p className="text-sm font-bold">正在创建项目...</p>
            </>
          )}
        </div>
      </main>
    );
  }

  return <CanvasWorkspace key={projectId} launch={{ ...launch, projectId }} />;
}

function CanvasWorkspace({ launch }: { launch: CanvasLaunchParams }) {
  const cleanPrompt = launch.prompt;
  const launchBanner = useMemo(
    () => formatLaunchBanner(launch),
    [launch.prompt, launch.model, launch.ratio, launch.duration, launch.hasPrompt],
  );
  const openingBundle = useMemo(() => {
    if (!launch.hasPrompt) return null;
    return buildOpeningDraft(launch);
  }, [cleanPrompt, launch.model, launch.ratio, launch.duration, launch.projectId, launch.hasPrompt, launch.prompt]);
  const launchAgentNote = useMemo(
    () => openingBundle?.agentNote || formatLaunchAgentNote(launch),
    [openingBundle, launch.prompt, launch.model, launch.ratio, launch.duration, launch.hasPrompt],
  );
  const seedWorkflow = useMemo(() => {
    if (openingBundle) return openingBundle.workflow;
    const empty = createEmptyWorkflow();
    return launch.projectId ? { ...empty, projectId: launch.projectId } : empty;
  }, [openingBundle, launch.projectId]);
  const seedWorldbook = useMemo(() => {
    if (openingBundle) return openingBundle.worldbook;
    return createDefaultWorldbook(seedWorkflow.projectId);
  }, [openingBundle, seedWorkflow.projectId]);
  const [workflow, setWorkflow] = useState<WorkflowDocument>(seedWorkflow);
  const [selectedNodeId, setSelectedNodeId] = useState<WorkflowNodeId | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<WorkflowNodeId>>(new Set());
  const [rubberBand, setRubberBand] = useState<{ startX: number; startY: number; currentX: number; currentY: number } | null>(null);
  const [nodeGroups, setNodeGroups] = useState<NodeGroup[]>([]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<WorkflowEdgeId | null>(null);
  const [connectionDraft, setConnectionDraft] = useState<ConnectionDraft | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchorNodeId, setMenuAnchorNodeId] = useState<WorkflowNodeId | null>(null);
  const [menuPosition, setMenuPosition] = useState<WorkflowPoint | null>(null);
  const [dragDraft, setDragDraft] = useState<DragDraft | null>(null);
  const [panDraft, setPanDraft] = useState<PanDraft | null>(null);
  const [connectionPreview, setConnectionPreview] = useState<ConnectionPreview | null>(null);
  const [banner, setBanner] = useState(() => launchBanner || canvasHelp);
  const [directorDesk, setDirectorDesk] = useState<DirectorDeskState | null>(null);
  const [persistenceState, setPersistenceState] = useState<PersistenceState>("loading");
  const [remoteWorkspaceRevision, setRemoteWorkspaceRevision] = useState<number | null>(null);
  const [workspaceConflict, setWorkspaceConflict] = useState(false);
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>("workflow");
  const [leftOpen, setLeftOpen] = useState(true);
  const [agentOpen, setAgentOpen] = useState(true);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileAgentOpen, setMobileAgentOpen] = useState(false);
  const [worldbook, setWorldbook] = useState<WorldbookDocument>(() => seedWorldbook);
  const [worldbookSelectedId, setWorldbookSelectedId] = useState<string | null>(null);
  const [worldbookQuery, setWorldbookQuery] = useState("");
  const [worldbookKind, setWorldbookKind] = useState<WorldbookEntryKind | "all">("all");
  const [canvasZoom, setCanvasZoom] = useState(1);
  /** Canvas-level undo stack (node add/delete/move/connect). Separate from Agent snapshots. */
  const [canvasUndoStack, setCanvasUndoStack] = useState<WorkspaceSnapshot[]>([]);
  const [canvasRedoStack, setCanvasRedoStack] = useState<WorkspaceSnapshot[]>([]);
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [studioSessionId, setStudioSessionId] = useState<string | null>(null);
  const [pendingAskUser, setPendingAskUser] = useState<AskUserPending | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentPreview, setAgentPreview] = useState<AgentOperationPreview | null>(null);
  const [agentSnapshots, setAgentSnapshots] = useState<WorkspaceSnapshot[]>([]);
  const [agentSessions, setAgentSessions] = useState<Array<{ id: string; title: string; updatedAt: string; lastMessageAt?: string | null }>>([]);
  const [detailNodeId, setDetailNodeId] = useState<WorkflowNodeId | null>(null);
  const [richTextNodeId, setRichTextNodeId] = useState<WorkflowNodeId | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: WorkflowNodeId | null } | null>(null);
  const workflowRef = useRef<WorkflowDocument>(seedWorkflow);
  const detailNode = detailNodeId ? getWorkflowNode(workflow, detailNodeId) : null;
  const richTextNode = richTextNodeId ? getWorkflowNode(workflow, richTextNodeId) : null;

  function handleNodeContentChange(nodeId: WorkflowNodeId, content: NodeContent) {
    const normalizedContent = content.kind === "text" && content.document ? createTextNodeContent(content.document) : content;
    setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((n) => (n.id === nodeId ? { ...n, content: normalizedContent } : n)),
    }));
  }

  function handleComposerPromptCommit(nodeId: WorkflowNodeId, prompt: string) {
    setWorkflow((current) => {
      let changed = false;
      const nodes = current.nodes.map((node) => {
        if (node.id !== nodeId) return node;
        if (node.kind === "image") {
          const content = node.content?.kind === "image" ? node.content : { kind: "image" as const };
          if (content.prompt === prompt) return node;
          changed = true;
          return { ...node, content: { ...content, prompt } };
        }
        if (node.kind === "video") {
          const content = node.content?.kind === "video" ? node.content : { kind: "video" as const };
          if (content.prompt === prompt) return node;
          changed = true;
          return { ...node, content: { ...content, prompt } };
        }
        if (node.kind === "audio") {
          const content = node.content?.kind === "audio" ? node.content : { kind: "audio" as const };
          if (content.text === prompt) return node;
          changed = true;
          return { ...node, content: { ...content, text: prompt } };
        }
        return node;
      });
      return changed ? { ...current, updatedAt: new Date().toISOString(), nodes } : current;
    });
  }

  function createComposerOutput(sourceNodeId: WorkflowNodeId, kind: "image" | "video" | "audio", prompt: string) {
    const sourceNode = getWorkflowNode(workflow, sourceNodeId);
    if (!sourceNode || !isRenderableNode(sourceNode)) return;

    const inserted = addWorkflowNode(workflow, kind, getSpawnPosition(kind, sourceNode, workflow), { connectFromNodeId: sourceNode.id });
    if (!inserted.nodeId) return;

    const content: NodeContent = kind === "image"
      ? { kind: "image", prompt }
      : kind === "video"
        ? { kind: "video", prompt }
        : { kind: "audio", text: prompt };
    const next = {
      ...inserted.workflow,
      nodes: inserted.workflow.nodes.map((node) => node.id === inserted.nodeId ? { ...node, content } : node),
    };
    setWorkflow(next);
    setSelectedNodeId(inserted.nodeId);
    setSelectedEdgeId(null);
    setBanner(`已创建并连接${getNodeDisplayLabel(kind)}节点，可继续配置后提交生成。`);
    scrollNodesIntoView(next, [sourceNode.id, inserted.nodeId]);
  }

  function handleDirectorRouteChange(nodeId: WorkflowNodeId, route: Route | null) {
    const normalizedRoute = route === null ? null : normalizeDirectorRoute(route);
    if (route !== null && !normalizedRoute) {
      setBanner("导演台路线数据无效，未保存到画布。");
      return;
    }

    setWorkflow((current) => {
      let changed = false;
      const nodes = current.nodes.map((node) => {
        if (node.id !== nodeId || node.kind !== "director") return node;
        if (sameDirectorRoute(node.directorRoute ?? null, normalizedRoute)) return node;
        changed = true;
        return { ...node, directorRoute: normalizedRoute ?? undefined };
      });
      return changed ? { ...current, updatedAt: new Date().toISOString(), nodes } : current;
    });
  }
  const [agentFocusToken, setAgentFocusToken] = useState(0);
  const [highlightedNodeIds, setHighlightedNodeIds] = useState<Set<WorkflowNodeId>>(new Set());
  const [assetLibrary] = useState<AssetLibrary>(m1SeedAssetLibrary);
  const [modelCatalog, setModelCatalog] = useState<ModelCatalogItem[]>([]);
  const [currentModel, setCurrentModel] = useState<string>("minimax-m3");
  const canvasRootRef = useRef<HTMLDivElement | null>(null);
  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const canvasZoomRef = useRef(1);
  const suppressCanvasClickRef = useRef(false);
  const suppressNodeClickRef = useRef(false);
  const suppressPortClickRef = useRef(false);
  const connectionPointerHadDraftRef = useRef(false);
  const panMovedRef = useRef(false);
  const spacePressedRef = useRef(false);
  const workflowLoadedRef = useRef(false);
  const directorExportPromisesRef = useRef(new Map<string, Promise<DirectorDeskExportReceipt>>());
  const remoteWorkspaceRef = useRef<{ projectId: string; revision: number } | null>(null);
  const remoteSavedFingerprintRef = useRef<string | null>(null);
  const latestWorkspaceFingerprintRef = useRef("");
  const workspaceConflictRef = useRef(false);
  const remoteSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const remoteSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    workflowRef.current = workflow;
  }, [workflow]);

  useEffect(() => {
    let cancelled = false;
    studioAgentApi.listModels()
      .then((models) => { if (!cancelled) setModelCatalog(models); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const workspaceFingerprint = useMemo(
    () => workspaceFingerprintOf(workflow, worldbook),
    [workflow, worldbook],
  );
  latestWorkspaceFingerprintRef.current = workspaceFingerprint;

  function updateWorkspaceConflict(conflict: boolean) {
    workspaceConflictRef.current = conflict;
    setWorkspaceConflict(conflict);
  }

  useEffect(() => {
    workflowLoadedRef.current = false;
    remoteWorkspaceRef.current = null;
    remoteSavedFingerprintRef.current = null;
    updateWorkspaceConflict(false);
    if (remoteSaveTimerRef.current) {
      window.clearTimeout(remoteSaveTimerRef.current);
      remoteSaveTimerRef.current = null;
    }
    setPersistenceState("loading");
    setRemoteWorkspaceRevision(null);
    let cancelled = false;
    let storedWorkflow: WorkflowDocument | null = null;
    let loadError = false;
    try {
      storedWorkflow = loadWorkflow(window.localStorage, seedWorkflow.projectId);
    } catch {
      loadError = true;
    }

    const fallbackWorldbook = seedWorldbook;
    let nextWorldbook = fallbackWorldbook;
    try {
      if (storedWorkflow) nextWorldbook = loadWorldbook(window.localStorage, fallbackWorldbook);
    } catch {
      nextWorldbook = fallbackWorldbook;
    }

    // Opening path: prompt + no local archive -> B1-b draft + one undo frame (P1).
    const shouldApplyOpening = launch.hasPrompt && !storedWorkflow && !loadError;
    let nextWorkflow = storedWorkflow ?? (shouldApplyOpening ? createEmptyWorkflow() : seedWorkflow);
    let nextSnapshots: WorkspaceSnapshot[] = [];

    if (shouldApplyOpening) {
      const emptyWorkflow: WorkflowDocument = {
        ...createEmptyWorkflow(),
        projectId: seedWorkflow.projectId,
        title: seedWorkflow.title,
        prompt: "",
      };
      const preOpening: WorkspaceSnapshot = {
        workflow: emptyWorkflow,
        worldbook: {
          ...createDefaultWorldbook(seedWorkflow.projectId),
          tone: "",
          style: "",
          hardRules: [],
          entries: [],
        },
      };
      const openingWorldbook = seedWorldbook;
      const applied = applyWorkspaceOps(preOpening, [
        { kind: "replace-workspace", workflow: seedWorkflow, worldbook: openingWorldbook },
      ]);
      nextWorkflow = applied.workflow;
      nextWorldbook = applied.worldbook;
      nextSnapshots = [cloneWorkspaceSnapshot(preOpening)];
      try {
        saveWorkflow(window.localStorage, nextWorkflow);
        saveWorldbook(window.localStorage, nextWorldbook);
      } catch {
        setPersistenceState("error");
      }
    } else if (!storedWorkflow && !loadError) {
      try {
        saveWorkflow(window.localStorage, nextWorkflow);
      } catch {
        setPersistenceState("error");
      }
    }

    setWorkflow(nextWorkflow);
    setWorldbook(nextWorldbook);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setMenuOpen(false);
    setMenuAnchorNodeId(null);
    setMenuPosition(null);
    setDragDraft(null);
    setPanDraft(null);
    setConnectionPreview(null);
    setDirectorDesk(null);
    setBanner(launchBanner || canvasHelp);
    setWorkspaceView("workflow");
    setWorldbookSelectedId(null);
    setAgentMessages(launchAgentNote ? [{ id: "launch_params", role: "assistant", text: launchAgentNote }] : []);
    setAgentPreview(null);
    setAgentSnapshots(nextSnapshots);
    setCanvasZoom(1);
    workflowLoadedRef.current = true;

    async function hydrateRemoteWorkspace() {
      try {
        const remote = await loadProjectWorkspace(nextWorkflow.projectId);
        if (cancelled) return;
        remoteWorkspaceRef.current = { projectId: remote.projectId, revision: remote.revision };
        remoteSavedFingerprintRef.current = workspaceFingerprintOf(remote.workflow, remote.worldbook);
        setRemoteWorkspaceRevision(remote.revision);
        updateWorkspaceConflict(false);
        setWorkflow(remote.workflow);
        setWorldbook(remote.worldbook);
        try {
          saveWorkflow(window.localStorage, remote.workflow);
          saveWorldbook(window.localStorage, remote.worldbook);
        } catch {
          setBanner("远端工作区已加载，但本地恢复副本保存失败。");
        }
        setPersistenceState("saved");
      } catch (error) {
        if (cancelled) return;
        if (isWorkspaceMissing(error)) {
          remoteWorkspaceRef.current = { projectId: nextWorkflow.projectId, revision: 0 };
          setRemoteWorkspaceRevision(0);
          updateWorkspaceConflict(false);
          setPersistenceState("saving");
          return;
        }
        if ((error as { code?: string }).code === "project_not_found") {
          setBanner("当前项目不存在或无权访问，未覆盖本地恢复副本。");
          setPersistenceState("error");
          return;
        }
        setPersistenceState(loadError || !isWorkspaceTransportError(error) ? "error" : "offline");
      }
    }

    void hydrateRemoteWorkspace();
    return () => {
      cancelled = true;
    };
  }, [seedWorkflow, seedWorldbook, launchBanner, launchAgentNote, launch.hasPrompt]);

  useEffect(() => {
    if (!workflowLoadedRef.current) return;
    try {
      saveWorkflow(window.localStorage, workflow);
      saveWorldbook(window.localStorage, worldbook);
    } catch {
      setPersistenceState("error");
      setBanner("本地恢复副本保存失败，当前内容仍保留在页面中。");
    }
  }, [workflow, worldbook]);

  useEffect(() => {
    if (!workflowLoadedRef.current || remoteWorkspaceRevision === null || workspaceConflict) return;
    const remote = remoteWorkspaceRef.current;
    if (!remote || remote.projectId !== workflow.projectId || remoteSavedFingerprintRef.current === workspaceFingerprint) return;

    if (remoteSaveTimerRef.current) window.clearTimeout(remoteSaveTimerRef.current);
    remoteSaveTimerRef.current = window.setTimeout(() => {
      remoteSaveTimerRef.current = null;
      remoteSaveQueueRef.current = remoteSaveQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          if (workspaceConflictRef.current) return;
          const activeRemote = remoteWorkspaceRef.current;
          if (!activeRemote || activeRemote.projectId !== workflow.projectId || remoteSavedFingerprintRef.current === workspaceFingerprint) return;
          const fingerprintToSave = workspaceFingerprint;
          setPersistenceState("saving");
          try {
            const saved = await saveProjectWorkspace(activeRemote.projectId, activeRemote.revision, workflow, worldbook);
            const currentRemote = remoteWorkspaceRef.current;
            if (!currentRemote || currentRemote.projectId !== saved.projectId) return;
            currentRemote.revision = saved.revision;
            remoteSavedFingerprintRef.current = fingerprintToSave;
            setRemoteWorkspaceRevision(saved.revision);
            setPersistenceState(latestWorkspaceFingerprintRef.current === fingerprintToSave ? "saved" : "saving");
          } catch (error) {
            if (isWorkspaceConflict(error)) {
              updateWorkspaceConflict(true);
              setPersistenceState("conflict");
              setBanner("远端工作区已有新版本，请选择加载远端版本或保留当前编辑覆盖远端。");
              return;
            }
            setPersistenceState(isWorkspaceTransportError(error) ? "offline" : "error");
          }
        });
    }, 450);

    return () => {
      if (remoteSaveTimerRef.current) {
        window.clearTimeout(remoteSaveTimerRef.current);
        remoteSaveTimerRef.current = null;
      }
    };
  }, [workflow, worldbook, workspaceFingerprint, remoteWorkspaceRevision, workspaceConflict]);

  async function resolveWorkspaceConflict(mode: "reload" | "overwrite") {
    const draftWorkflow = workflow;
    const draftWorldbook = worldbook;
    const projectId = draftWorkflow.projectId;
    setPersistenceState("resolving");
    try {
      let remote: Awaited<ReturnType<typeof loadProjectWorkspace>> | null = null;
      try {
        remote = await loadProjectWorkspace(projectId);
      } catch (error) {
        if (!isWorkspaceMissing(error)) throw error;
      }
      if (workflowRef.current.projectId !== projectId) return;

      if (mode === "reload") {
        if (!remote) {
          remoteWorkspaceRef.current = { projectId, revision: 0 };
          remoteSavedFingerprintRef.current = null;
          setRemoteWorkspaceRevision(0);
          updateWorkspaceConflict(false);
          setPersistenceState("saving");
          return;
        }
        remoteWorkspaceRef.current = { projectId: remote.projectId, revision: remote.revision };
        remoteSavedFingerprintRef.current = workspaceFingerprintOf(remote.workflow, remote.worldbook);
        setRemoteWorkspaceRevision(remote.revision);
        setWorkflow(remote.workflow);
        setWorldbook(remote.worldbook);
        try {
          saveWorkflow(window.localStorage, remote.workflow);
          saveWorldbook(window.localStorage, remote.worldbook);
        } catch {
          setBanner("远端版本已加载，但本地恢复副本保存失败。");
        }
        updateWorkspaceConflict(false);
        setPersistenceState("saved");
        setBanner("已加载远端工作区版本。");
        return;
      }

      const saved = await saveProjectWorkspace(projectId, remote?.revision ?? 0, draftWorkflow, draftWorldbook);
      if (workflowRef.current.projectId !== projectId) return;
      const savedFingerprint = workspaceFingerprintOf(draftWorkflow, draftWorldbook);
      remoteWorkspaceRef.current = { projectId: saved.projectId, revision: saved.revision };
      remoteSavedFingerprintRef.current = savedFingerprint;
      setRemoteWorkspaceRevision(saved.revision);
      updateWorkspaceConflict(false);
      setPersistenceState(latestWorkspaceFingerprintRef.current === savedFingerprint ? "saved" : "saving");
      setBanner("已用当前编辑覆盖远端工作区版本。");
    } catch (error) {
      if (isWorkspaceConflict(error)) {
        updateWorkspaceConflict(true);
        setPersistenceState("conflict");
        return;
      }
      setPersistenceState(isWorkspaceTransportError(error) ? "offline" : "error");
    }
  }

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
  const statusLine = connectionDraft
    ? `${connectionDraft.side === "output" ? "输出" : "输入"} · ${getNodeTitle(workflow, connectionDraft.nodeId)}${connectionDraft.replaceEdgeId ? " · 重连" : ""}`
    : banner;
  const showStatusLine = statusLine !== canvasHelp;
  const selectedWorldbookEntry = worldbook.entries.find((entry) => entry.id === worldbookSelectedId);
  const agentTargetTitle = selectedNode?.title ?? selectedWorldbookEntry?.title ?? null;
  const agentMentionItems = useMemo<AgentMentionItem[]>(() => [
    ...visibleNodes.map((node) => ({ id: node.id, label: node.title, kind: nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">].label })),
    ...assetLibrary.referenceImages.map((asset) => ({ id: asset.id, label: asset.label, kind: asset.role === "scene-background" ? "场景" : asset.role === "style" ? "风格" : "资产" })),
    ...worldbook.entries.map((entry) => ({ id: entry.id, label: entry.title, kind: "世界书" })),
    ...modelCatalog
      .filter((model) => model.enabled)
      .map((model) => ({
        id: model.id,
        label:
          model.displayName
          + (typeof model.creditCost === "number" ? `（${model.creditCost}积分/次）` : "")
          + (model.minModelTier && model.minModelTier !== "free" ? ` 🔒${model.minModelTier}` : ""),
        kind: "模型",
      })),
  ], [assetLibrary.referenceImages, visibleNodes, worldbook.entries, modelCatalog]);

  function clearWorkspaceSelection() {
    setSelectedNodeId(null);
    setSelectedNodeIds(new Set());
    setSelectedEdgeId(null);
    setConnectionDraft(null);
    setConnectionPreview(null);
    setMenuOpen(false);
    setMenuAnchorNodeId(null);
    setMenuPosition(null);
    setDetailNodeId(null);
    setRichTextNodeId(null);
    setBanner("已清空选中状态。");
  }

  function handleTryAction(action: TryActionKind, nodeId: WorkflowNodeId) {
    const node = getWorkflowNode(workflow, nodeId);
    if (!node) return;
    switch (action) {
      case "open-text-editor":
        setRichTextNodeId(nodeId);
        break;
      case "create-video":
        createComposerOutput(nodeId, "video", "");
        break;
      case "create-image":
        createComposerOutput(nodeId, "image", "");
        break;
      case "create-audio":
        createComposerOutput(nodeId, "audio", "");
        break;
      case "audio-to-video":
        createComposerOutput(nodeId, "video", "");
        break;
    }
  }

  function handleTitleRename(nodeId: WorkflowNodeId, title: string) {
    const trimmed = title.trim();
    if (!trimmed) return;
    setWorkflow((current) => ({
      ...current,
      updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((n) => (n.id === nodeId ? { ...n, title: trimmed } : n)),
    }));
    setBanner(`已将节点重命名为 ${trimmed}。`);
  }

  function openMenu(anchorNodeId?: WorkflowNodeId | null, position?: WorkflowPoint | null) {
    const anchor = anchorNodeId === undefined ? selectedNodeId : anchorNodeId;
    const anchorNode = anchor ? getWorkflowNode(workflow, anchor) : undefined;
    const viewport = canvasViewportRef.current;
    let resolvedPosition = position ?? null;

    if (viewport) {
      const menuWidth = 236 / canvasZoom;
      const menuHeight = NODE_MENU_VISUAL_HEIGHT / canvasZoom;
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
    setMenuOpen(false);    setBanner(node ? `已选中 ${node.title}。` : canvasHelp);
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
    if (!node || !canvasViewportRef.current) return;

    selectNode(nodeId);
    scrollNodesIntoView(workflow, [nodeId]);
  }

  /**
   * Center the viewport on a set of nodes. Takes the document explicitly so callers can pass
   * the post-mutation workflow before React state has caught up.
   */
  function scrollNodesIntoView(target: WorkflowDocument, nodeIds: Iterable<WorkflowNodeId>) {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;

    const boxes = [...nodeIds]
      .map((nodeId) => getWorkflowNode(target, nodeId))
      .filter((node): node is WorkflowNode => Boolean(node))
      .map((node) => node.box);
    if (boxes.length === 0) return;

    const centerX = (Math.min(...boxes.map((box) => box.x)) + Math.max(...boxes.map((box) => box.x + box.width))) / 2;
    const centerY = (Math.min(...boxes.map((box) => box.y)) + Math.max(...boxes.map((box) => box.y + box.height))) / 2;
    const zoom = canvasZoomRef.current || 1;
    window.requestAnimationFrame(() => {
      viewport.scrollTo({
        left: Math.max(0, centerX * zoom - viewport.clientWidth / 2),
        top: Math.max(0, centerY * zoom - viewport.clientHeight / 2),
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

  async function ensureStudioSession() {
    if (studioSessionId) return studioSessionId;
    const session = await studioAgentApi.openSession({
      workspaceId: seedWorkflow.projectId || "local-canvas",
      projectId: seedWorkflow.projectId,
      modelId: currentModel,
      title: seedWorkflow.title || "画布会话",
    });
    setStudioSessionId(session.id);
    void refreshSessions(seedWorkflow.projectId);
    return session.id;
  }

  async function handleSwitchModel(modelId: string) {
    setCurrentModel(modelId);
    // Reset session to force new session with new model
    if (studioSessionId) {
      setStudioSessionId(null);
      setAgentMessages([]);
      setAgentPreview(null);
    }
  }

  async function refreshSessions(workspaceId: string) {
    try {
      const list = await studioAgentApi.listSessions(workspaceId);
      setAgentSessions(list);
    } catch { /* silent */ }
  }

  async function handleAgentSubmit(text: string) {
    const userMessage: AgentMessage = { id: `agent_message_${Date.now()}`, role: "user", text };
    setAgentMessages((current) => [...current, userMessage]);
    setAgentBusy(true);
    setPendingAskUser(null);

    // Local deterministic canvas ops still win for explicit structure commands;
    // everything else is free-form and belongs to the backend Root Agent.
    const preview = createAgentPreview(text, { selectedNodeId, selectedNodeTitle: agentTargetTitle, explicitOnly: true });
    if (preview) {
      setAgentPreview(preview);
      setAgentMessages((current) => [...current, { id: `${preview.id}_message`, role: "assistant", text: "我先整理成一组可回看的画布操作，应用前不会修改工作流。" }]);
      setBanner(canvasHelp);
      setAgentBusy(false);
      return;
    }

    try {
      const sessionId = await ensureStudioSession();
      const sent = await studioAgentApi.sendMessage(sessionId, {
        text,
        workspaceSnapshot: {
          title: workflow.title,
          prompt: workflow.prompt,
          nodeCount: workflow.nodes.length,
          edgeCount: workflow.edges.length,
          selectedNodeId,
          nodes: workflow.nodes.slice(0, 30).map((n) => ({ id: n.id, kind: n.kind, title: n.title, status: n.status })),
        },
      });
      if (sent.run.status === "waiting_user") {
        await absorbPendingAskUser(sessionId);
      } else {
        const remote = await studioAgentApi.listMessages(sessionId);
        await ingestAssistantReply(remote, {
          text: "（无回复）",
          banner: sent.run.status === "succeeded" ? "创作 Agent 已回复。" : `Agent run: ${sent.run.status}`,
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "创作 Agent 调用失败";
      // Backend unreachable: fall back to the local catch-all op so the canvas stays usable.
      const fallback = createAgentPreview(text, { selectedNodeId, selectedNodeTitle: agentTargetTitle });
      if (fallback) setAgentPreview(fallback);
      setAgentMessages((current) => [...current, {
        id: `agent_message_${Date.now()}_err`,
        role: "assistant",
        text: `后端 Agent 暂不可用：${message}。${fallback ? "已改用本地画布操作，确认后可应用。" : "仍可使用本地画布指令。"}`,
      }]);
      setBanner(fallback ? "后端 Agent 调用失败，已回退本地画布操作。" : "后端 Agent 调用失败，已回退本地能力。");
    } finally {
      setAgentBusy(false);
    }
  }

  async function handleAskUserAnswer(optionId?: string, freeText?: string) {
    if (!pendingAskUser || !studioSessionId) return;
    setAgentBusy(true);
    try {
      const answered = await studioAgentApi.answerAskUser(pendingAskUser.id, { optionId, freeText });
      setPendingAskUser(null);
      setAgentMessages((current) => [
        ...current,
        { id: `ask_ans_${Date.now()}`, role: "user", text: freeText || optionId || "已确认" },
      ]);
      // Resuming can pause again if the agent needs a follow-up confirmation.
      if (answered.run.status === "waiting_user") {
        await absorbPendingAskUser(studioSessionId);
        return;
      }
      const remote = await studioAgentApi.listMessages(studioSessionId);
      await ingestAssistantReply(remote, {
        text: "已收到确认。",
        banner: answered.run.status === "succeeded" ? "已确认并继续。" : `Ask-user resume: ${answered.run.status}`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "确认失败";
      setBanner(`ask-user 确认失败：${message}`);
    } finally {
      setAgentBusy(false);
    }
  }

  async function absorbPendingAskUser(sessionId: string) {
    const pending = await studioAgentApi.listPendingAskUser(sessionId);
    const ask = pending[0] ?? null;
    setPendingAskUser(ask);
    const question = ask?.request?.question || "需要你确认后继续。";
    setAgentMessages((current) => [...current, { id: `ask_${Date.now()}`, role: "assistant", text: `需要确认：${question}` }]);
    setBanner("Agent 等待你的确认（ask-user）。");
  }

  /**
   * Render the newest assistant reply: text, canvas op previews, and generation intents.
   * Both are proposals — nothing has been applied or billed until the user confirms.
   */
  async function ingestAssistantReply(
    messages: Awaited<ReturnType<typeof studioAgentApi.listMessages>>,
    fallback: { text: string; banner: string },
  ) {
    const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
    const content = (lastAssistant?.content || {}) as AgentAssistantContent;
    const replyText = String(content.text || fallback.text);
    const previews = content.workspaceOpsPreviews ?? [];
    const generationIntents = content.generationIntents ?? [];

    // One confirm card for both: generation carries 需确认 because it spends credits.
    const canvasPreview = previewFromBackendWorkspaceOps(previews, replyText);
    const generationOps = operationsFromGenerationIntents(generationIntents);
    const operations = [...(canvasPreview?.operations ?? []), ...generationOps];
    if (operations.length) {
      setAgentPreview({
        id: canvasPreview?.id || `be_preview_${Date.now()}`,
        text: replyText,
        operations,
        status: "pending",
        createdAt: new Date().toISOString(),
      });
    }

    const notes: string[] = [];
    if (previews.length) {
      const summaries = previews.map((p) => p.summary || p.previewId).filter(Boolean).join("；");
      notes.push(canvasPreview
        ? `[画布提议 x${canvasPreview.operations.length}] ${summaries}（确认后可应用）`
        : `[画布提议 x${previews.length}] ${summaries}（暂无可自动应用的操作）`);
    }
    if (generationOps.length) {
      notes.push(`[待确认生成 x${generationOps.length}] ${generationOps.map((op) => op.summary).join("；")}（确认后才会计费）`);
    }

    setAgentMessages((current) => [...current, {
      id: lastAssistant?.id || `agent_message_${Date.now()}_reply`,
      role: "assistant",
      text: notes.length ? `${replyText}\n\n${notes.join("\n")}` : replyText,
    }]);
    setBanner(
      operations.length ? `创作 Agent 提议了 ${operations.length} 项变更，确认后生效。` : fallback.banner,
    );
  }

  /**
   * Plan ops without claiming the ids they will produce. The caller re-applies these ops, and
   * addWorkflowNode mints a fresh id per call, so any id minted while planning is a phantom —
   * added nodes must be identified by diffing the applied document instead.
   */
  function buildWorkspaceOpsFromAgent(
    operations: AgentOperation[],
    current: WorkspaceSnapshot,
  ): {
    ops: WorkspaceOp[];
    touchedNodeIds: Set<WorkflowNodeId>;
    selection: { kind: "added"; index: number } | { kind: "clear" } | undefined;
  } {
    const ops: WorkspaceOp[] = [];
    const touchedNodeIds = new Set<WorkflowNodeId>();
    let selection: { kind: "added"; index: number } | { kind: "clear" } | undefined = undefined;
    let addedCount = 0;
    let working = current.workflow;
    let lastInserted: WorkflowNode | undefined;

    for (const operation of operations) {
      if (operation.kind === "add-node" && operation.nodeKind) {
        const anchor = selectedNodeId ? getWorkflowNode(working, selectedNodeId) : undefined;
        // Lay out against the node just inserted: without an anchor getSpawnPosition returns
        // one fixed point per kind, so a batch of same-kind nodes would stack exactly.
        const position = getSpawnPosition(operation.nodeKind, lastInserted ?? anchor, working);
        const title = readString(operation.payload?.title);
        ops.push({
          kind: "add-node",
          nodeKind: operation.nodeKind,
          position,
          connectFromNodeId: anchor?.id,
          title,
          status: "default",
        });
        // Simulated only so the next op in the batch can lay out against this one.
        const inserted = addWorkflowNode(working, operation.nodeKind, position, {
          connectFromNodeId: anchor?.id,
          title,
          status: "default",
        });
        working = inserted.workflow;
        if (inserted.nodeId) {
          lastInserted = getWorkflowNode(working, inserted.nodeId);
        }
        selection = { kind: "added", index: addedCount };
        addedCount += 1;
        if (anchor?.id) touchedNodeIds.add(anchor.id);
      } else if (operation.kind === "delete-node" && operation.targetNodeId) {
        ops.push({ kind: "delete-node", nodeId: operation.targetNodeId });
        touchedNodeIds.add(operation.targetNodeId);
        working = removeWorkflowNode(working, operation.targetNodeId);
        selection = { kind: "clear" };
      } else if (operation.kind === "update-node" && operation.targetNodeId) {
        const status =
          typeof operation.payload?.status === "string"
            ? (operation.payload.status as WorkflowNode["status"])
            : "active";
        ops.push({
          kind: "update-node",
          nodeId: operation.targetNodeId,
          status,
          title: readString(operation.payload?.title),
          summary: readString(operation.payload?.summary),
        });
        touchedNodeIds.add(operation.targetNodeId);
      } else if (operation.kind === "generate-video") {
        const video = working.nodes.find((node) => node.kind === "video");
        if (video) {
          ops.push({ kind: "update-node", nodeId: video.id, status: "generating" });
          touchedNodeIds.add(video.id);
        }
      }
      // charge-credits / delete-asset: confirm gate only; no workspace mutation here.
    }

    return { ops, touchedNodeIds, selection };
  }

  async function applyAgentPreview() {
    if (!agentPreview) return;
    if (
      agentPreview.operations.some((operation) => operation.confirmRequired) &&
      !window.confirm("该操作会触发生成或额度消耗，确认继续？")
    ) {
      return;
    }

    // Backend generation intents are not canvas ops; they are confirmed over the API.
    const generationPreviewIds = agentPreview.operations
      .map((operation) => readString(operation.payload?.generationPreviewId))
      .filter((previewId): previewId is string => Boolean(previewId));

    const before = cloneWorkspaceSnapshot({ workflow, worldbook });
    const { ops, touchedNodeIds, selection } = buildWorkspaceOpsFromAgent(
      agentPreview.operations,
      before,
    );
    if (ops.length === 0) {
      setAgentPreview(null);
      if (generationPreviewIds.length) {
        await confirmGenerationIntents(generationPreviewIds);
      } else {
        setBanner("没有可应用到画布的操作。");
      }
      return;
    }

    setAgentSnapshots((current) => [...current, before].slice(-8));
    const next = applyWorkspaceOps(before, ops);

    // Ids are minted during apply, so read the added nodes off the applied document.
    const beforeNodeIds = new Set(before.workflow.nodes.map((node) => node.id));
    const addedNodeIds = next.workflow.nodes.map((node) => node.id).filter((id) => !beforeNodeIds.has(id));
    const affectedNodeIds = new Set<WorkflowNodeId>([
      ...addedNodeIds,
      ...[...touchedNodeIds].filter((id) => getWorkflowNode(next.workflow, id)),
    ]);
    const selectNodeId =
      selection?.kind === "added" ? addedNodeIds[selection.index] ?? null
      : selection?.kind === "clear" ? null
      : undefined;

    setWorkflow(next.workflow);
    setWorldbook(next.worldbook);
    if (selectNodeId !== undefined) setSelectedNodeId(selectNodeId);
    setHighlightedNodeIds(affectedNodeIds);
    window.setTimeout(() => setHighlightedNodeIds(new Set()), 1600);
    // "已应用到画布" is not credible if the nodes landed outside the viewport.
    scrollNodesIntoView(next.workflow, affectedNodeIds);
    setAgentPreview(null);
    setAgentMessages((current) => [
      ...current,
      {
        id: `agent_message_${Date.now()}_applied`,
        role: "assistant",
        text: "已应用到画布，并生成了一个可撤销快照。",
      },
    ]);
    setBanner("Agent 操作已应用。");

    if (generationPreviewIds.length) {
      await confirmGenerationIntents(generationPreviewIds);
    }
  }

  /** Confirmed generations become real tasks. Reports per-intent so one failure stays visible. */
  async function confirmGenerationIntents(previewIds: string[]) {
    if (!studioSessionId) return;
    const results: string[] = [];
    for (const previewId of previewIds) {
      try {
        results.push(describeGenerationTask(await studioAgentApi.confirmGenerationIntent(studioSessionId, previewId)));
      } catch (error) {
        results.push(`失败（${error instanceof Error ? error.message : "未知错误"}）`);
      }
    }
    setAgentMessages((current) => [...current, {
      id: `agent_message_${Date.now()}_gen`,
      role: "assistant",
      text: `[生成任务 x${results.length}] ${results.join("；")}`,
    }]);
    setBanner(`已提交 ${results.length} 个生成任务。`);
  }

  /** Push current workspace state to canvas undo stack (max 20 frames, clears redo). */
  function pushCanvasSnapshot() {
    setCanvasUndoStack((prev) => [...prev, { workflow, worldbook }].slice(-20));
    setCanvasRedoStack([]);
  }

  function undoCanvasOp() {
    const previous = canvasUndoStack.at(-1);
    if (!previous) return;
    setCanvasRedoStack((prev) => [...prev, { workflow, worldbook }]);
    setWorkflow(previous.workflow);
    setWorldbook(previous.worldbook);
    setCanvasUndoStack((prev) => prev.slice(0, -1));
    setBanner("已撤销。");
  }

  function redoCanvasOp() {
    const next = canvasRedoStack.at(-1);
    if (!next) return;
    setCanvasUndoStack((prev) => [...prev, { workflow, worldbook }]);
    setWorkflow(next.workflow);
    setWorldbook(next.worldbook);
    setCanvasRedoStack((prev) => prev.slice(0, -1));
    setBanner("已重做。");
  }

  function undoAgentOperation() {
    const previous = agentSnapshots.at(-1);
    if (!previous) return;
    const restored = applyWorkspaceOps(
      { workflow, worldbook },
      [{ kind: "replace-workspace", workflow: previous.workflow, worldbook: previous.worldbook }],
    );
    setWorkflow(restored.workflow);
    setWorldbook(restored.worldbook);
    setAgentSnapshots((current) => current.slice(0, -1));
    setAgentMessages((current) => [
      ...current,
      {
        id: `agent_message_${Date.now()}_undo`,
        role: "assistant",
        text: "已撤销上一组 Agent 操作。",
      },
    ]);
    setBanner("已撤销 Agent 操作。");
  }

  function handleCanvasDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const assetId = event.dataTransfer.getData("application/x-zhiying-asset");
    if (!assetId) return;
    createNodeFromAsset(assetId, toCanvasPoint(event.clientX, event.clientY));
  }

  function createNodeFromAsset(assetId: string, point?: WorkflowPoint) {
    const asset = assetLibrary.referenceImages.find((item) => item.id === assetId);
    if (!asset) return;
    const existing = visibleNodes.find((node) => node.config.assetId === asset.id);
    if (existing && window.confirm(`${asset.label} 已在画布中，是否复用现有节点？\n取消则创建副本。`)) {
      locateNode(existing.id);
      return;
    }
    const kind: Exclude<WorkflowNodeKind, "start" | "end"> = asset.role === "scene-background" ? "scene" : asset.role === "style" ? "image" : "character";
    const inserted = addWorkflowNode(workflow, kind, getSpawnPosition(kind, undefined, workflow, point ?? getCanvasCenterPoint()), { title: existing ? `${asset.label} 副本` : asset.label, summary: asset.notes, config: { assetId: asset.id }, status: "active" });
    setWorkflow(inserted.workflow);
    setSelectedNodeId(inserted.nodeId ?? null);
    setSelectedEdgeId(null);
    setBanner(`已将资产 ${asset.label} 放入画布。`);
  }

  function getCanvasCenterPoint(): WorkflowPoint {
    const viewport = canvasViewportRef.current;
    if (!viewport) return { x: 520, y: 280 };
    const zoom = canvasZoomRef.current || 1;
    return {
      x: (viewport.scrollLeft + viewport.clientWidth / 2) / zoom,
      y: (viewport.scrollTop + viewport.clientHeight / 2) / zoom,
    };
  }

  function openDirectorDesk(nodeId: WorkflowNodeId) {
    const context = buildDirectorDeskContext(workflow, nodeId);

    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    setMenuOpen(false);
    setConnectionDraft(null);
    setDirectorDesk({ nodeId });
    setBanner(`已进入 3D 导演台，已准备 ${context.inputs.length} 个上游资产。`);
  }

  function closeDirectorDesk() {
    setDirectorDesk(null);
    setBanner("已返回画布。");
  }

  async function receiveDirectorDeskCaptures(nodeId: WorkflowNodeId, captures: DirectorDeskCapture[]) {
    if (captures.length === 0) return;

    // Upload each capture to RustFS, replacing dataUrl with a permanent URL when possible.
    const persistedCaptures = await Promise.all(
      captures.map(async (capture) => {
        try {
          const storageUri = await uploadDirectorDeskData(
            capture.dataUrl,
            "image/png",
            "director-capture",
            workflowRef.current.projectId
          );
          return { ...capture, dataUrl: storageUri };
        } catch { /* fall back to original dataUrl */ }
        return capture;
      }),
    );

    const captureAssets = persistedCaptures.map((capture) => capture.dataUrl);
    const captureFiles = persistedCaptures.map((capture) => capture.fileName);

    setWorkflow((current) => {
      const downstreamVideoNodeIds = new Set(getMutableDownstreamVideoNodeIds(current, nodeId));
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
                { label: "参考帧", value: String(persistedCaptures.length) },
                { label: "工程", value: "已连接" },
              ],
              preview: {
                ...node.preview,
                assets: captureAssets,
                caption: `${persistedCaptures.length} 张 3D 参考帧`,
              },
              config: {
                ...node.config,
                captureCount: persistedCaptures.length,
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
                { label: "3D参考", value: String(persistedCaptures.length) },
                ...node.metrics.filter((metric) => metric.label !== "3D参考").slice(0, 1),
              ],
              preview: {
                ...node.preview,
                assets: captureAssets,
                caption: `${persistedCaptures.length} 张 3D 参考帧已接入`,
              },
              config: {
                ...node.config,
                directorReferenceCount: persistedCaptures.length,
                directorReferenceFrames: captureFiles,
                directorReferenceSource: directorTitle,
              },
            };
          }

          return node;
        }),
      };
    });
    setBanner(`已从 3D 导演台接收 ${persistedCaptures.length} 张参考图，并同步到下游视频节点。`);
  }

  function receiveDirectorDeskProject(nodeId: WorkflowNodeId, project: DirectorProjectSnapshot) {
    setWorkflow((current) => {
      const node = getWorkflowNode(current, nodeId);
      if (!node || node.kind !== "director" || sameDirectorProjectSnapshot(node.directorProject, project)) return current;
      return {
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((item) => item.id === nodeId ? { ...item, directorProject: project } : item),
      };
    });
  }

  async function receiveDirectorDeskReferenceVideo(
    nodeId: WorkflowNodeId,
    video: DirectorDeskReferenceVideo
  ): Promise<DirectorDeskExportReceipt> {
    const key = `${nodeId}:${video.exportId}`;
    const existing = directorExportPromisesRef.current.get(key);
    if (existing) return existing;

    const operation = (async (): Promise<DirectorDeskExportReceipt> => {
      const existingResult = workflowRef.current.nodes.find(
        (node) => node.directorExport?.sourceDirectorNodeId === nodeId && node.directorExport.exportId === video.exportId
      );
      if (existingResult) {
        return { exportId: video.exportId, ok: true, message: "该导出结果已在画布中保留。" };
      }

      try {
        const storageUri = await uploadDirectorDeskData(
          await readBlobAsDataUrl(video.blob),
          video.mimeType,
          "director-video",
          workflowRef.current.projectId
        );
        const result = appendDirectorVideoExport(workflowRef.current, nodeId, {
          exportId: video.exportId,
          storageUri,
          fileName: video.fileName,
          mimeType: video.mimeType,
          durationMs: video.durationMs,
          fps: video.fps,
          width: video.width,
          height: video.height,
          cameraPath: video.cameraPath,
        });

        if (!result.nodeId) {
          throw new Error("当前导演台节点不存在，未创建视频结果。");
        }

        workflowRef.current = result.workflow;
        setWorkflow(result.workflow);
        const seconds = Math.round(video.durationMs / 100) / 10;
        const message = result.appended
          ? `已保存 ${seconds}s 3D 运镜视频，并新增独立结果节点。`
          : "该导出结果已在画布中保留。";
        setBanner(message);
        return { exportId: video.exportId, ok: true, message };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "视频上传失败";
        const message = `3D 导演台导出未保存：${reason}`;
        setBanner(message);
        return { exportId: video.exportId, ok: false, message: `${reason}，未创建视频结果。` };
      }
    })();

    directorExportPromisesRef.current.set(key, operation);
    try {
      return await operation;
    } finally {
      directorExportPromisesRef.current.delete(key);
    }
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

  function isLegalConnectionTarget(nodeId: WorkflowNodeId, side: WorkflowPortSide) {
    if (!connectionDraft) return false;
    if (connectionDraft.nodeId === nodeId || connectionDraft.side === side) return false;

    const sourceNodeId = connectionDraft.side === "output" ? connectionDraft.nodeId : nodeId;
    const targetNodeId = connectionDraft.side === "input" ? connectionDraft.nodeId : nodeId;
    return !workflow.edges.some((edge) => edge.source.nodeId === sourceNodeId && edge.target.nodeId === targetNodeId);
  }

  function insertNode(kind: Exclude<WorkflowNodeKind, "start" | "end">) {
    pushCanvasSnapshot();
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
      pushCanvasSnapshot();
      setWorkflow((current) => removeWorkflowEdge(current, selectedEdge.id));
      setSelectedEdgeId(null);
      setSelectedNodeId(selectedEdge.source.nodeId);
      setConnectionDraft(null);
      setBanner(`已删除连线 ${selectedEdge.label}。`);
      return true;
    }

    if (selectedNodeId && selectedNode && isRenderableNode(selectedNode)) {
      pushCanvasSnapshot();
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

  function handleBackgroundClick(event: React.MouseEvent<HTMLElement>) {
    if (suppressCanvasClickRef.current) {
      suppressCanvasClickRef.current = false;
      return;
    }
    if (!isBlankCanvasEvent(event)) return;
    clearWorkspaceSelection();
  }

  function handleCanvasContextMenu(event: React.MouseEvent<HTMLElement>) {
    event.preventDefault();
    const nodeEl = (event.target as HTMLElement).closest("[data-node-card]");
    const nodeId = nodeEl?.getAttribute("data-node-id") as WorkflowNodeId | null;
    setContextMenu({ x: event.clientX, y: event.clientY, nodeId });
  }

  function handleContextAction(action: string, nodeId: WorkflowNodeId | null) {
    switch (action) {
      case "fit": fitCanvas(); break;
      case "clear": clearCanvas(); break;
      case "duplicate":
        if (nodeId) { const node = getWorkflowNode(workflow, nodeId); if (node) duplicateNode(nodeId); }
        break;
      case "delete":
        if (nodeId) {
          const next = removeWorkflowNode(workflow, nodeId);
          setWorkflow(next);
          if (selectedNodeId === nodeId) setSelectedNodeId(findFallbackSelectedNodeId(next, nodeId));
          if (detailNodeId === nodeId) setDetailNodeId(null);
          if (richTextNodeId === nodeId) setRichTextNodeId(null);
        }
        break;
      case "expand":
        if (nodeId) { setSelectedNodeId(nodeId); setDetailNodeId(nodeId); }
        break;
    }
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

  function openToolbarMenu(event: React.MouseEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    openMenu(selectedNodeId, toCanvasPoint(rect.left, rect.top - NODE_MENU_VISUAL_HEIGHT - 8));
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
    if (!isBlankCanvasEvent(event)) return;
    const isMouseMiddlePan = event.pointerType === "mouse" && event.button === 1;
    const isMouseSpacePan = event.pointerType === "mouse" && event.button === 0 && spacePressedRef.current;
    const isTouchOrPenPan = event.pointerType !== "mouse" && event.button === 0;
    if (!isMouseMiddlePan && !isMouseSpacePan && !isTouchOrPenPan) return;

    const viewport = canvasViewportRef.current;
    if (!viewport) return;

    event.preventDefault();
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
    setPendingAskUser(null);
    // Keep undo stack: clearing chat must not drop strong undo snapshots.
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

      if (event.code === "Space") {
        event.preventDefault();
        spacePressedRef.current = true;
        return;
      }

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
        return;
      }

      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undoCanvasOp();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "z") {
        event.preventDefault();
        redoCanvasOp();
        return;
      }

      if (event.key === "0") {
        event.preventDefault();
        fitCanvas();
        setBanner("已适配全部画布节点。");
        return;
      }

      if (event.key === "1") {
        event.preventDefault();
        resetCanvasZoom();
        setBanner("已恢复 100% 缩放。");
      }
    }

    function handleKeyUp(event: KeyboardEvent) {
      if (event.code === "Space") {
        spacePressedRef.current = false;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      spacePressedRef.current = false;
    };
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
            <div className="text-[11px] text-[#777c85]">正在读取项目工作区和本地恢复副本</div>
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
          persistenceLabel={getPersistenceLabel(persistenceState)}
          onExportWorkflow={exportWorkflow}
          onClearCanvas={clearCanvas}
          leftPanel={workspaceView === "workflow" ? <WorkflowSidebar workflow={workflow} library={assetLibrary} selectedNodeId={selectedNodeId} onLocateNode={locateNode} onSendToAgent={focusAgentOnNode} onCreateAssetNode={(assetId) => createNodeFromAsset(assetId)} /> : <WorldbookSidebar document={worldbook} selectedId={worldbookSelectedId} query={worldbookQuery} kind={worldbookKind} onSelect={selectWorldbookEntry} onQueryChange={setWorldbookQuery} onKindChange={setWorldbookKind} onCreate={createWorldbookEntry} />}
          agentPanel={(
            <div className="flex size-full min-h-0 flex-col">
              {pendingAskUser ? (
                <div className="shrink-0 border-b border-[#2a2c30] bg-[#1d2024] px-3 py-2 text-xs text-[#f1f1f2]">
                  <div className="mb-2 font-semibold">需要确认：{pendingAskUser.request?.question || "请选择"}</div>
                  <div className="flex flex-wrap gap-2">
                    {(pendingAskUser.request?.options || []).map((opt) => (
                      <button key={opt.id} type="button" disabled={agentBusy} className="rounded-md bg-[#e9e9ea] px-2 py-1 font-bold text-[#18191b] disabled:opacity-50" onClick={() => handleAskUserAnswer(opt.id)}>
                        {opt.label}
                      </button>
                    ))}
                    <button type="button" disabled={agentBusy} className="rounded-md border border-[#3a3d44] px-2 py-1 text-[#c7cad1] disabled:opacity-50" onClick={() => handleAskUserAnswer(undefined, "稍后再说")}>稍后再说</button>
                  </div>
                </div>
              ) : null}
              <div className="min-h-0 flex-1">
                <AgentPanel
                  messages={agentMessages}
                  preview={agentPreview}
                  canUndo={agentSnapshots.length > 0}
                  contextTitle={agentTargetTitle || (agentBusy ? "思考中…" : null)}
                  focusToken={agentFocusToken}
                  mentionItems={agentMentionItems}
                  onSubmit={handleAgentSubmit}
                  onApply={applyAgentPreview}
                  onCancel={() => { setAgentPreview(null); setBanner("已取消 Agent 操作预览。"); }}
                  onClear={clearAgentConversation}
                  onUndo={undoAgentOperation}
                  sessions={agentSessions}
                  onSelectSession={async (sid) => { setStudioSessionId(sid); const remote = await studioAgentApi.listMessages(sid); setAgentMessages(remote.map(m => ({ id: m.id, role: m.role === "assistant" ? "assistant" : "user", text: String((m.content as { text?: string })?.text || "") }))); }}
                  models={modelCatalog}
                  currentModel={currentModel}
                  onSwitchModel={handleSwitchModel}
                />
              </div>
            </div>
          )}
          canvas={workspaceView === "workflow" ? (
            <div className="absolute inset-0">
              <div ref={canvasViewportRef} className="absolute inset-0 cursor-grab overflow-auto overscroll-contain bg-[#111214] active:cursor-grabbing" data-canvas-viewport onPointerDown={startCanvasPan} onDragOver={(event) => event.preventDefault()} onDrop={handleCanvasDrop}>
                <div className="relative shrink-0" style={{ width: CANVAS_WORLD_WIDTH * canvasZoom, height: CANVAS_WORLD_HEIGHT * canvasZoom }}>
                  <div ref={canvasRootRef} className="relative shrink-0 touch-manipulation bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.04),transparent_42%),radial-gradient(circle,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[size:auto,22px_22px]" style={{ width: CANVAS_WORLD_WIDTH, height: CANVAS_WORLD_HEIGHT, transform: `scale(${canvasZoom})`, transformOrigin: "0 0" }} data-canvas-root onClick={handleBackgroundClick} onDoubleClick={handleCanvasDoubleClick} onContextMenu={handleCanvasContextMenu}>
                    <svg className="pointer-events-none absolute inset-0 size-full text-white/10" aria-hidden="true"><WorkflowEdgeLayer edges={visibleEdges} nodesById={nodeMap} selectedEdgeId={selectedEdgeId} selectedNodeId={selectedNodeId} onSelectEdge={selectEdge} /></svg>
                    {connectionPreview ? <svg className="pointer-events-none absolute inset-0 z-20 size-full overflow-visible" aria-hidden="true">{(() => { const node = getWorkflowNode(workflow, connectionPreview.nodeId); if (!node) return null; const path = buildCurve(getPortPoint(node, connectionPreview.side), connectionPreview); return <><path d={path} className="fill-none stroke-violet-400/75" strokeWidth="2" strokeLinecap="round" strokeDasharray="7 7" /><circle cx={connectionPreview.x} cy={connectionPreview.y} r="3.5" fill="rgba(167,139,250,0.95)" /></>; })()}</svg> : null}
                    {visibleNodes.map((node) => <WorkflowNodeCard key={node.id} node={node} selected={selectedNodeId === node.id} highlighted={highlightedNodeIds.has(node.id)} connectionDraft={connectionDraft} inputConnectable={isLegalConnectionTarget(node.id, "input")} outputConnectable={isLegalConnectionTarget(node.id, "output")} onSelect={() => selectNode(node.id)} onFocusAgent={() => focusAgentOnNode(node.id, false)} onOpenAdd={() => openMenu(node.id)} onOpenDirector={node.kind === "director" ? () => openDirectorDesk(node.id) : undefined} onPortClick={(side) => handlePortClick(node.id, side)} onPortPointerDown={(side, event) => handlePortPointerDown(node.id, side, event)} onDragStart={(event) => startNodeDrag(node.id, event)} onTryAction={handleTryAction} onTitleRename={handleTitleRename} />)}
                    {isLocalComposerNode(selectedNode) ? (
                      <NodeLocalComposer
                        node={selectedNode}
                        models={modelCatalog}
                        currentModel={currentModel}
                        style={{
                          position: "absolute",
                          left: clamp(selectedNode.box.x, 12, CANVAS_WORLD_WIDTH - 392),
                          top: clamp(selectedNode.box.y + selectedNode.box.height + 12, 12, CANVAS_WORLD_HEIGHT - 280),
                          transform: `scale(${1 / canvasZoom})`,
                          transformOrigin: "0 0",
                        }}
                        onClose={clearWorkspaceSelection}
                        onOpenTextEditor={() => setRichTextNodeId(selectedNode.id)}
                        onOpenDetails={() => setDetailNodeId(selectedNode.id)}
                        onPromptCommit={(prompt) => handleComposerPromptCommit(selectedNode.id, prompt)}
                        onCreateOutput={(kind, prompt) => createComposerOutput(selectedNode.id, kind, prompt)}
                        onSwitchModel={handleSwitchModel}
                      />
                    ) : null}
                    {menuOpen ? <WorkflowNodeMenu anchorLabel={menuAnchorNodeId ? getNodeTitle(workflow, menuAnchorNodeId) : null} position={menuPosition} zoom={canvasZoom} onClose={() => setMenuOpen(false)} onPick={insertNode} /> : null}
                  </div>
                </div>
              </div>
              {isCanvasEmpty && !menuOpen ? (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-6" aria-hidden="true">
                  <span className="rounded-md bg-[#1b1d20]/70 px-3 py-1.5 text-[11px] font-semibold text-[#777c85] shadow-sm backdrop-blur-sm">双击画布添加节点</span>
                </div>
              ) : null}
              <div className="absolute bottom-4 left-4 z-20 flex items-center gap-0.5 rounded-lg border border-[#34363b] bg-[#1d1f22]/95 p-1 shadow-[0_8px_20px_rgba(0,0,0,0.28)] backdrop-blur-xl">
                <button type="button" className="grid size-9 place-items-center rounded-md text-[#f2f2f3] transition hover:bg-[#2b2d31]" onClick={openToolbarMenu} aria-label="添加节点" title="添加节点"><Plus className="size-4" /></button>
                <span className="mx-1 h-5 w-px bg-[#34363b]" />
                <button type="button" className="grid size-9 place-items-center rounded-md text-[#d2d4d8] transition hover:bg-[#2b2d31] disabled:opacity-40" onClick={() => changeCanvasZoom(-CANVAS_ZOOM_STEP)} disabled={canvasZoom <= CANVAS_MIN_ZOOM} aria-label="缩小画布" title="缩小"><ZoomOut className="size-4" /></button>
                <button type="button" className="min-w-[3.25rem] rounded-md px-1.5 text-center text-[11px] font-bold text-[#d2d4d8] transition hover:bg-[#2b2d31]" onClick={resetCanvasZoom} title="重置缩放" aria-label={`重置缩放，当前 ${Math.round(canvasZoom * 100)}%`}>{Math.round(canvasZoom * 100)}%</button>
                <button type="button" className="grid size-9 place-items-center rounded-md text-[#d2d4d8] transition hover:bg-[#2b2d31] disabled:opacity-40" onClick={() => changeCanvasZoom(CANVAS_ZOOM_STEP)} disabled={canvasZoom >= CANVAS_MAX_ZOOM} aria-label="放大画布" title="放大"><ZoomIn className="size-4" /></button>
                <span className="mx-1 h-5 w-px bg-[#34363b]" />
                <button type="button" className="grid size-9 place-items-center rounded-md text-[#d2d4d8] transition hover:bg-[#2b2d31]" onClick={fitCanvas} aria-label="适配画布" title="适配视图"><Maximize2 className="size-4" /></button>
              </div>
              {showStatusLine ? <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 max-w-[calc(100%-340px)] -translate-x-1/2 truncate rounded-md border border-[#303237] bg-[#1b1d20]/92 px-3 py-1.5 text-center text-[11px] font-semibold text-[#969ba4] shadow-sm backdrop-blur-xl" role="status" aria-live="polite">{statusLine}</div> : null}
              {richTextNode?.kind === "text" ? (
                <RichTextEditorDialog
                  title={richTextNode.title}
                  content={getRichTextDocument(richTextNode.content?.kind === "text" ? richTextNode.content : undefined)}
                  onChange={(document) => handleNodeContentChange(richTextNode.id, createTextNodeContent(document))}
                  onClose={() => setRichTextNodeId(null)}
                />
              ) : null}
              {detailNode ? (
                <NodeDetailDrawer
                  node={detailNode}
                  workflow={workflow}
                  onClose={() => setDetailNodeId(null)}
                  onContentChange={handleNodeContentChange}
                  onLocateNode={(nodeId) => { setSelectedNodeId(nodeId); scrollNodesIntoView(workflow, [nodeId]); }}
                  onDirectorRouteChange={handleDirectorRouteChange}
                  onOpenDirectorDesk={openDirectorDesk}
                />
              ) : null}
              {contextMenu ? (
                <CanvasContextMenu
                  x={contextMenu.x}
                  y={contextMenu.y}
                  items={contextMenu.nodeId ? [
                    { id: "expand", label: "打开详细编辑", icon: "✏" },
                    { id: "duplicate", label: "复制节点", icon: "📋" },
                    { id: "sep1", label: "", separator: true },
                    { id: "delete", label: "删除节点", icon: "🗑", destructive: true },
                  ] : [
                    { id: "add", label: "添加节点", icon: "+" },
                    { id: "sep0", label: "", separator: true },
                    { id: "undo", label: "撤销", icon: "↩", hint: "⌘Z", disabled: canvasUndoStack.length === 0 },
                    { id: "redo", label: "重做", icon: "↪", hint: "⇧⌘Z", disabled: canvasRedoStack.length === 0 },
                    { id: "sep1", label: "", separator: true },
                    { id: "clear", label: "清空画布", icon: "🗑", destructive: true },
                  ]}
                  onSelect={(action) => {
                    if (action === "undo") { undoCanvasOp(); }
                    else if (action === "redo") { redoCanvasOp(); }
                    else if (action === "add") { openMenu(null, toCanvasPoint(contextMenu.x, contextMenu.y)); }
                    else handleContextAction(action, contextMenu.nodeId);
                  }}
                  onClose={() => setContextMenu(null)}
                />
              ) : null}
            </div>
          ) : <WorldbookEditor document={worldbook} entry={selectedWorldbookEntry} onDocumentChange={(patch) => setWorldbook((current) => ({ ...current, ...patch, updatedAt: new Date().toISOString() }))} onEntryChange={updateWorldbookEntry} onDelete={deleteWorldbookEntry} onCreate={createWorldbookEntry} />}
        />
      </section>

      {persistenceState === "conflict" ? (
        <div className="absolute left-1/2 top-14 z-[80] flex max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-md border border-amber-300/35 bg-[#25211a]/95 px-3 py-2 text-xs text-amber-100 shadow-[0_10px_28px_rgba(0,0,0,0.32)] backdrop-blur-xl" role="alert">
          <span className="font-semibold">保存冲突</span>
          <button type="button" className="rounded-md border border-[#575044] px-2 py-1 font-semibold text-[#f4e8c8] hover:bg-[#393126]" onClick={() => void resolveWorkspaceConflict("reload")}>加载远端版本</button>
          <button type="button" className="rounded-md bg-[#e8dfcc] px-2 py-1 font-bold text-[#211f1a] hover:bg-white" onClick={() => void resolveWorkspaceConflict("overwrite")}>保留当前并覆盖远端</button>
        </div>
      ) : null}

      {directorDesk ? (
        <DirectorDeskHost
          nodeId={directorDesk.nodeId}
          context={buildDirectorDeskContext(workflow, directorDesk.nodeId)}
          onClose={closeDirectorDesk}
          onCaptures={(captures) => receiveDirectorDeskCaptures(directorDesk.nodeId, captures)}
          onProjectSync={(project) => receiveDirectorDeskProject(directorDesk.nodeId, project)}
          onReferenceVideo={(video) => receiveDirectorDeskReferenceVideo(directorDesk.nodeId, video)}
          onPanoramaRemoved={() => setBanner("3D 导演台已移除同步场景图，画布节点仍保留输入连线。")}
          onRouteSync={(route) => handleDirectorRouteChange(directorDesk.nodeId, route)}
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
  onCreateAssetNode,
}: {
  workflow: WorkflowDocument;
  library: AssetLibrary;
  selectedNodeId: WorkflowNodeId | null;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
  onSendToAgent: (nodeId: WorkflowNodeId) => void;
  onCreateAssetNode: (assetId: string) => void;
}) {
  const [tab, setTab] = useState<"canvas" | "assets">("canvas");
  const [query, setQuery] = useState("");
  const [previewAssetId, setPreviewAssetId] = useState<string | null>(null);
  const nodes = getWorkflowVisibleNodes(workflow);
  const normalizedQuery = query.trim().toLowerCase();
  const filteredNodes = normalizedQuery ? nodes.filter((node) => node.title.toLowerCase().includes(normalizedQuery) || node.summary.toLowerCase().includes(normalizedQuery)) : nodes;
  const filteredAssets = normalizedQuery ? library.referenceImages.filter((asset) => asset.label.toLowerCase().includes(normalizedQuery) || (asset.notes ?? "").toLowerCase().includes(normalizedQuery)) : library.referenceImages;
  const previewAsset = library.referenceImages.find((asset) => asset.id === previewAssetId);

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
        <div className="min-h-0 flex-1 overflow-auto">
          {filteredNodes.length > 0 ? filteredNodes.map((node) => {
            const meta = nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">];
            const Icon = meta.icon;
            return (
              <div
                key={node.id}
                draggable
                className={`group flex w-full items-center gap-2 border-b border-[#27292d] px-3 py-2 transition ${selectedNodeId === node.id ? "bg-[#26282d]" : "hover:bg-[#1f2124]"}`}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "copy";
                  event.dataTransfer.setData("application/x-zhiying-node", node.id);
                  event.dataTransfer.setData("text/plain", node.title);
                }}
              >
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => onLocateNode(node.id)} title="定位到画布节点">
                  <span className={`grid size-4 shrink-0 place-items-center rounded ${meta.port}`}>
                    <Icon className="size-2.5 text-white" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-[#d9dadd]">{node.title}</span>
                </button>
                <button type="button" className="grid size-6 shrink-0 place-items-center rounded text-[#777c85] opacity-70 transition hover:bg-[#303237] hover:text-white group-hover:opacity-100 focus-visible:opacity-100" onClick={() => onSendToAgent(node.id)} aria-label={`将 ${node.title} 发送给 Agent`} title="发送给 Agent">
                  <Bot className="size-3.5" />
                </button>
              </div>
            );
          }) : <div className="p-4 text-center text-xs text-[#777c85]">{normalizedQuery ? "暂无匹配节点" : "画布暂无节点"}</div>}
        </div>
      ) : (
        <div className="relative min-h-0 flex-1 overflow-auto p-2">
          <div className="px-2 py-2 text-[10px] leading-4 text-[#777c85]">拖入画布即可创建节点</div>
          {previewAsset ? (
            <div className="mb-2 rounded-lg border border-[#34373d] bg-[#202225] p-2 text-xs shadow-[0_10px_26px_rgba(0,0,0,0.25)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-black text-[#f1f1f2]">{previewAsset.label}</div>
                  <div className="mt-1 text-[11px] leading-4 text-[#9ca0a8]">{previewAsset.notes}</div>
                </div>
                <button type="button" className="text-[#777c85] hover:text-white" onClick={() => setPreviewAssetId(null)} aria-label="关闭资产预览">×</button>
              </div>
              <button type="button" className="mt-2 rounded-md border border-[#3b3e44] px-2 py-1 text-[11px] font-bold text-[#d9dadd] hover:bg-[#292c31]" onClick={() => onCreateAssetNode(previewAsset.id)}>
                创建节点
              </button>
            </div>
          ) : null}
          {filteredAssets.map((asset) => <div key={asset.id} draggable className="flex cursor-grab items-center gap-2 border-b border-[#27292d] px-2 py-2.5 active:cursor-grabbing" onClick={() => setPreviewAssetId(asset.id)} onDoubleClick={() => onCreateAssetNode(asset.id)} onDragStart={(event) => { event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("application/x-zhiying-asset", asset.id); event.dataTransfer.setData("text/plain", asset.label); }}><span className={`grid size-8 shrink-0 place-items-center rounded-md text-[10px] font-black ${asset.role === "scene-background" ? "bg-[#17362d] text-[#93e9bf]" : asset.role === "style" ? "bg-[#3b2b12] text-[#f7d995]" : "bg-[#15383d] text-[#8debf2]"}`}>{asset.role === "scene-background" ? "景" : asset.role === "style" ? "风" : "图"}</span><span className="min-w-0"><span className="block truncate text-xs font-bold text-[#d9dadd]">{asset.label}</span><span className="mt-0.5 block truncate text-[10px] text-[#777c85]">{asset.notes}</span></span></div>)}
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
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const menuGroups = [
    { title: "添加节点", kinds: new Set<Exclude<WorkflowNodeKind, "start" | "end">>(["text", "image", "video", "audio", "director"]) },
    { title: "脚本/合成", kinds: new Set<Exclude<WorkflowNodeKind, "start" | "end">>(["script", "shot"]) },
  ];
  const visibleTemplates = workflowNodeTemplates.filter((template) => {
    if (!normalizedQuery) return true;
    return [template.label, template.subtitle, template.menuHint].some((value) => value.toLowerCase().includes(normalizedQuery));
  });
  const menuStyle = position ? { left: position.x, top: position.y } : { left: 98, top: "30%" };

  return (
    <div
      className="absolute z-50 w-[236px] overflow-hidden rounded-lg border border-[#3b3e44] bg-[#1b1d20]/98 text-[#f1f1f2] shadow-[0_12px_32px_rgba(0,0,0,0.42)] backdrop-blur-xl"
      data-menu
      style={{ ...menuStyle, transform: `scale(${1 / zoom})`, transformOrigin: "0 0" }}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#2d3035] px-3 py-2">
        <span className="truncate text-xs font-bold text-[#d9dadd]">{anchorLabel ? `接在 ${anchorLabel} 后` : "添加节点"}</span>
        <button type="button" className="grid size-6 shrink-0 place-items-center rounded text-[#777c85] transition hover:bg-[#303237] hover:text-white" onClick={onClose} aria-label="关闭节点菜单" title="关闭">
          <X className="size-3.5" />
        </button>
      </div>
      <div className="border-b border-[#2d3035] p-2">
        <label className="flex h-8 items-center gap-1.5 rounded-md border border-[#303237] bg-[#202225] px-2 text-[#777c85] focus-within:border-[#565b64]">
          <Search className="size-3.5 shrink-0" />
          <input value={query} autoFocus onChange={(event) => setQuery(event.target.value)} placeholder="搜索角色 / 分镜 / 视频" className="min-w-0 flex-1 bg-transparent text-[11px] text-[#e0e1e4] outline-none placeholder:text-[#777c85]" aria-label="搜索节点模板" />
          {query ? <button type="button" className="grid size-4 place-items-center rounded text-[#777c85] hover:bg-[#303237] hover:text-white" onClick={() => setQuery("")} aria-label="清空节点搜索"><X className="size-3" /></button> : null}
        </label>
      </div>
      <div className="max-h-[308px] overflow-auto p-1">
        {menuGroups.map((group) => {
          const templates = visibleTemplates.filter((template) => group.kinds.has(template.kind));
          if (templates.length === 0) return null;
          return (
            <div key={group.title} className="py-1">
              <div className="px-2 pb-1 pt-0.5 text-[10px] font-black text-[#70757e]">{group.title}</div>
              {templates.map((template) => {
                const meta = nodeKindMeta[template.kind as Exclude<WorkflowNodeKind, "start" | "end">];
                const Icon = meta.icon;
                return (
                  <button
                    type="button"
                    key={template.kind}
                    onClick={() => onPick(template.kind)}
                    className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition hover:bg-[#292c31] focus-visible:bg-[#292c31] focus-visible:outline-none"
                  >
                    <span className={`grid size-4 shrink-0 place-items-center rounded ${meta.port}`}>
                      <Icon className="size-2.5 text-white" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-[#d9dadd]">{template.label}</span>
                      <span className="block truncate text-[10px] text-[#777c85]">{template.menuHint}</span>
                    </span>
                    <Plus className="size-3 shrink-0 text-[#5f646d] transition group-hover:text-[#f1f1f2]" />
                  </button>
                );
              })}
            </div>
          );
        })}
        {visibleTemplates.length === 0 ? <div className="px-3 py-6 text-center text-xs text-[#777c85]">没有匹配的节点</div> : null}
      </div>
    </div>
  );
}

/** Inline-editable node title in the external title bar */
function NodeTitleDisplay({
  nodeId,
  title,
  onRename,
}: {
  nodeId: WorkflowNodeId;
  title: string;
  onRename: (id: WorkflowNodeId, title: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);

  useEffect(() => { setDraft(title); }, [title]);

  function commit() {
    setEditing(false);
    const next = draft.trim() || title;
    if (next !== title) onRename(nodeId, next);
    else setDraft(title);
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") commit();
          if (e.key === "Escape") { setDraft(title); setEditing(false); }
        }}
        onPointerDown={(e) => e.stopPropagation()}
        className="min-w-0 flex-1 truncate rounded bg-[#202225] px-1 text-[11px] text-[#f1f1f2] outline-none ring-1 ring-[#565b64]"
        aria-label="节点名称"
      />
    );
  }

  return (
    <span
      className="min-w-0 flex-1 cursor-text truncate text-[11px] text-[#9ca0a8] hover:text-[#d9dadd]"
      onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}
      title={title}
    >
      {title}
    </span>
  );
}

function WorkflowNodeCard({
  node,
  selected,
  highlighted,
  connectionDraft,
  inputConnectable,
  outputConnectable,
  onSelect,
  onFocusAgent,
  onOpenAdd,
  onOpenDirector,
  onPortClick,
  onPortPointerDown,
  onDragStart,
  onTryAction,
  onTitleRename,
}: {
  node: WorkflowNode;
  selected: boolean;
  highlighted: boolean;
  connectionDraft: ConnectionDraft | null;
  inputConnectable: boolean;
  outputConnectable: boolean;
  onSelect: () => void;
  onFocusAgent: () => void;
  onOpenAdd: () => void;
  onOpenDirector?: () => void;
  onPortClick: (side: WorkflowPortSide) => void;
  onPortPointerDown: (side: WorkflowPortSide, event: React.PointerEvent<HTMLButtonElement>) => void;
  onDragStart: (event: React.PointerEvent<HTMLElement>) => void;
  onTryAction: (action: TryActionKind, nodeId: WorkflowNodeId) => void;
  onTitleRename: (nodeId: WorkflowNodeId, title: string) => void;
}) {
  const template = getWorkflowNodeTemplate(node.kind as Exclude<WorkflowNodeKind, "start" | "end">);
  if (!template) return null;

  const meta = nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">];
  const isGenerating = node.status === "generating";
  const isError = node.status === "error";

  const shellClass = selected
    ? `z-30 ${meta.selected}`
    : highlighted
      ? "z-20 border-[#f0c65f] ring-2 ring-[#f0c65f]/35 shadow-[0_0_0_1px_rgba(240,198,95,0.28)]"
      : `z-10 ${meta.shell}`;

  const showPorts = selected || Boolean(connectionDraft);

  return (
    <div
      className="group/node absolute select-none"
      style={{ left: node.box.x, top: node.box.y, width: node.box.width }}
      data-node-card
      data-node-id={node.id}
      onPointerDown={onDragStart}
    >
      {/* ── External title (floats 24px above card) ── */}
      <div className="absolute -top-6 left-0 right-0 flex items-center gap-1 px-0.5">
        <span className={`grid size-[15px] shrink-0 place-items-center rounded-[4px] ${meta.port}`}>
          <meta.icon className="size-2.5 text-white" />
        </span>
        <NodeTitleDisplay nodeId={node.id} title={node.title} onRename={onTitleRename} />
        {isGenerating && (
          <span className="size-2.5 shrink-0 animate-spin rounded-full border border-white/15 border-t-white/70" />
        )}
        {isError && <span className="shrink-0 text-[10px] text-[#f87171]">⚠</span>}
        {/* @ drag-to-agent */}
        <button
          type="button"
          draggable
          className="shrink-0 rounded px-0.5 text-[11px] font-black text-[#5f646d] transition hover:bg-[#2a2c30] hover:text-[#9ca0a8]"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onDragStart={(e) => {
            e.stopPropagation();
            e.dataTransfer.effectAllowed = "copy";
            e.dataTransfer.setData("application/x-zhiying-node", node.id);
            e.dataTransfer.setData("text/plain", node.title);
          }}
          aria-label={`拖动引用 ${node.title} 到 Agent`}
          title="拖到 Agent 引用节点"
        >
          @
        </button>
      </div>

      {/* ── Card body ── */}
      <article
        className={`relative overflow-hidden rounded-[10px] border shadow-[0_6px_20px_rgba(0,0,0,0.28)] transition duration-150 hover:border-[#4a4d54] ${shellClass} ${isError ? "!border-[#7f1d1d]" : ""}`}
        style={{ width: node.box.width, height: node.box.height }}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        onClick={(e) => { if (!(e.target as HTMLElement).closest("button,input,textarea")) onSelect(); }}
        onDoubleClick={(e) => { e.stopPropagation(); onFocusAgent(); }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(); }
        }}
      >
        {/* Content fills full card */}
        <div className="size-full overflow-hidden">
          {renderMiniPreview(node, meta.preview, template, (action) => onTryAction(action, node.id))}
        </div>

        {/* Generating overlay */}
        {isGenerating && (
          <div className="pointer-events-none absolute inset-0 z-10">
            {node.kind === "image" && <div className="absolute inset-0 backdrop-blur-xl" />}
            {node.kind !== "image" && <div className="absolute inset-0 bg-[#111214]/80" />}
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#3a3d44] bg-[#1d1f22]/90 px-3 py-1.5">
                <span className="text-[11px] text-[#d9dadd]">生成中...</span>
                <button type="button" className="text-[11px] text-[#9ca0a8] hover:text-white" onClick={(e) => e.stopPropagation()}>取消</button>
              </div>
            </div>
          </div>
        )}

        {/* Error overlay */}
        {isError && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#111214]/70 p-3">
            <span className="text-base text-[#f87171]">⚠</span>
            <span className="text-[11px] text-[#f87171]">生成失败</span>
            <button type="button" className="rounded-md border border-[#7f1d1d] px-2.5 py-1 text-[11px] text-[#fca5a5] hover:bg-[#3d1d1d]" onClick={(e) => e.stopPropagation()}>重试</button>
          </div>
        )}

        {/* Director button */}
        {onOpenDirector && (
          <button type="button" className="absolute right-1.5 top-1.5 z-20 grid size-6 place-items-center rounded-md bg-[#2a2c30]/80 text-[#9ca0a8] hover:bg-[#3a3d44] hover:text-white" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onOpenDirector(); }} aria-label="打开 3D 导演台" title="3D 导演台">
            <Box className="size-3.5" />
          </button>
        )}

        {/* Add-node shortcut button */}
        <button type="button" className="absolute bottom-1.5 right-1.5 z-20 grid size-5 place-items-center rounded-md bg-[#2a2c30]/80 text-[#9ca0a8] opacity-0 transition hover:bg-[#3a3d44] hover:text-white group-hover/node:opacity-100" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onOpenAdd(); }} aria-label={`给 ${node.title} 添加后续节点`} title="添加后续节点">
          <Plus className="size-3" />
        </button>
      </article>

      {/* ── ⊕ Port buttons ── */}
      <PortButton
        nodeId={node.id} side="input"
        active={connectionDraft?.nodeId === node.id && connectionDraft.side === "input"}
        connectable={inputConnectable}
        dimmed={Boolean(connectionDraft) && !inputConnectable && !(connectionDraft?.nodeId === node.id && connectionDraft.side === "input")}
        visible={showPorts} cardHeight={node.box.height}
        onPointerDown={(e) => onPortPointerDown("input", e)}
        onClick={(e) => { e.stopPropagation(); onPortClick("input"); }}
      />
      <PortButton
        nodeId={node.id} side="output"
        active={connectionDraft?.nodeId === node.id && connectionDraft.side === "output"}
        connectable={outputConnectable}
        dimmed={Boolean(connectionDraft) && !outputConnectable && !(connectionDraft?.nodeId === node.id && connectionDraft.side === "output")}
        visible={showPorts} cardHeight={node.box.height}
        onPointerDown={(e) => onPortPointerDown("output", e)}
        onClick={(e) => { e.stopPropagation(); onPortClick("output"); }}
      />
    </div>
  );
}

/** ⊕ circular port button — visible when selected or in connection-draft mode */
function PortButton({
  nodeId, side, active, connectable, dimmed, visible, cardHeight, onPointerDown, onClick,
}: {
  nodeId: WorkflowNodeId;
  side: WorkflowPortSide;
  active: boolean;
  connectable: boolean;
  dimmed: boolean;
  visible: boolean;
  cardHeight: number;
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
      className={`absolute z-20 grid size-7 touch-none place-items-center rounded-full border-2 transition-all duration-150 after:absolute after:-inset-3 ${
        isInput ? "-left-3.5" : "-right-3.5"
      } ${
        active
          ? "border-violet-400 bg-violet-900/60 text-violet-200 scale-110 shadow-[0_0_0_4px_rgba(167,139,250,0.15)]"
          : connectable
            ? "border-sky-400 bg-sky-900/60 text-sky-200 scale-110 shadow-[0_0_0_4px_rgba(56,189,248,0.18)]"
            : "border-[#3a3d44] bg-[#1d1f22] text-[#6b7079] hover:border-[#565b64] hover:text-[#d9dadd] hover:scale-110"
      } ${dimmed ? "opacity-35 scale-90" : ""} ${visible ? "opacity-100" : "opacity-0 pointer-events-none"}`}
      style={{ top: Math.max(0, cardHeight / 2 - 14) }}
      aria-label={isInput ? "连接输入口" : "连接输出口"}
      title={isInput ? "输入口" : "输出口"}
      onPointerDown={onPointerDown}
      onClick={onClick}
    >
      <Plus className="size-3.5" />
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
              opacity={selected ? 1 : hasFlow ? 0.85 : 0.55}
              style={hasFlow ? { animation: "edge-flow 1s linear infinite" } : undefined}
            />
          </g>
        );
      })}
    </g>
  );
}

export function DirectorDeskHost({
  nodeId,
  context,
  onClose,
  onCaptures,
  onProjectSync,
  onReferenceVideo,
  onPanoramaRemoved,
  onRouteSync,
}: {
  nodeId: WorkflowNodeId;
  context: DirectorDeskContext;
  onClose: () => void;
  onCaptures: (captures: DirectorDeskCapture[]) => void;
  onProjectSync: (project: DirectorProjectSnapshot) => void;
  onReferenceVideo: (video: DirectorDeskReferenceVideo) => Promise<DirectorDeskExportReceipt>;
  onPanoramaRemoved: () => void;
  onRouteSync: (route: Route | null) => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const embeddedCaptureFingerprintRef = useRef("");
  const directorUrl = `/director-desk/index.html?theme=dark&embed=canvas&instanceId=${encodeURIComponent(nodeId)}`;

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

      if (event.data?.type === "storyai:director-desk-route-synced") {
        const payload = event.data.payload;
        if (!hasRoutePayload(payload)) return;
        if (payload.route === null) {
          onRouteSync(null);
          return;
        }
        const route = normalizeDirectorRoute(payload.route);
        if (route) onRouteSync(route);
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

      if (event.data?.type === "storyai:director-desk-project-synced") {
        const payload = event.data.payload ?? {};
        if (payload.instanceId !== nodeId) return;
        const project = readDirectorProjectSnapshot(payload.project);
        if (project) onProjectSync(project);
        return;
      }

      if (event.data?.type === "storyai:director-desk-reference-video-sent") {
        const payload = event.data.payload ?? {};
        const blob = payload.video;
        if (!(blob instanceof Blob) || !blob.type.startsWith("video/") || blob.size === 0) return;
        const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
        const exportId = typeof payload.exportId === "string" ? payload.exportId.trim() : "";
        if (!exportId) return;
        const cameraPath = readDirectorCameraPath(payload.cameraPath);
        void onReferenceVideo({
          exportId,
          blob,
          fileName: typeof payload.fileName === "string" ? payload.fileName : "director-reference.webm",
          mimeType: blob.type,
          durationMs: number(payload.durationMs),
          fps: number(payload.fps),
          width: number(payload.width),
          height: number(payload.height),
          cameraPath,
        }).then((receipt) => {
          iframeRef.current?.contentWindow?.postMessage(
            { type: "storyai:director-desk-export-status", payload: receipt },
            window.location.origin
          );
        });
      }
    }

    window.addEventListener("message", handleMessage);
    const captureSyncTimer = window.setInterval(syncEmbeddedCaptures, 750);
    return () => {
      window.clearInterval(captureSyncTimer);
      window.removeEventListener("message", handleMessage);
    };
  }, [context, nodeId, onCaptures, onClose, onPanoramaRemoved, onProjectSync, onReferenceVideo, onRouteSync]);

  return (
    <section className="fixed inset-0 z-[80] bg-[#050505] text-white">
      <iframe
        ref={iframeRef}
        title="3D导演台"
        src={directorUrl}
        className="size-full border-0"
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
        route: context.route ?? null,
        project: context.project ?? null,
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

function sameDirectorProjectSnapshot(left: DirectorProjectSnapshot | undefined, right: DirectorProjectSnapshot) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function readDirectorProjectSnapshot(value: unknown): DirectorProjectSnapshot | null {
  if (!isPlainRecord(value)) return null;
  const candidate = value as Partial<DirectorProjectSnapshot>;
  if (
    candidate.format !== "3d-director-desk-project"
    || candidate.schemaVersion !== 1
    || typeof candidate.exportedAt !== "string"
    || !isEmbeddedDirectorProject(candidate.project)
  ) {
    return null;
  }
  return candidate as DirectorProjectSnapshot;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Mirrors the versioned project contract enforced by the embedded editor. */
function isEmbeddedDirectorProject(value: unknown): value is Record<string, unknown> {
  if (!isPlainRecord(value)) return false;
  return value.version === 1
    && isPlainRecord(value.scene)
    && typeof value.scene.backgroundColor === "string"
    && Array.isArray(value.assets)
    && Array.isArray(value.objects)
    && Array.isArray(value.cameras);
}

function readDirectorCameraPath(value: unknown): Array<{ fov: number; position: number[]; target: number[] }> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((point) => {
    if (!point || typeof point !== "object" || Array.isArray(point)) return [];
    const candidate = point as { fov?: unknown; position?: unknown; target?: unknown };
    if (
      typeof candidate.fov !== "number"
      || !Number.isFinite(candidate.fov)
      || !Array.isArray(candidate.position)
      || !Array.isArray(candidate.target)
      || !candidate.position.every((item) => typeof item === "number" && Number.isFinite(item))
      || !candidate.target.every((item) => typeof item === "number" && Number.isFinite(item))
    ) {
      return [];
    }
    return [{
      fov: candidate.fov,
      position: [...candidate.position] as number[],
      target: [...candidate.target] as number[],
    }];
  });
}

function readBlobAsDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("无法读取导出视频"));
    reader.onload = () => typeof reader.result === "string"
      ? resolve(reader.result)
      : reject(new Error("导出视频编码失败"));
    reader.readAsDataURL(blob);
  });
}

async function uploadDirectorDeskData(base64: string, contentType: string, kind: string, projectId: string) {
  const data = await api<StorageUploadResponse>("/api/v1/storage/upload-base64", {
    method: "POST",
    body: { base64, contentType, kind, projectId },
  });
  const storageUri = typeof data?.url === "string" ? data.url.trim() : "";
  if (data?.ok !== true || !storageUri) {
    const message = typeof data?.error === "string" ? data.error : "宿主存储未返回有效结果";
    throw new Error(message);
  }
  return storageUri;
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

function readString(value: unknown): string | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  return text ? text : undefined;
}

function hasRoutePayload(value: unknown): value is { route: unknown } {
  return typeof value === "object" && value !== null && Object.prototype.hasOwnProperty.call(value, "route");
}

function sameDirectorRoute(left: Route | null, right: Route | null) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function describeGenerationTask(task: AgentGenerationTask) {
  if (task.ok === false) return `失败（${task.error || "未知错误"}）`;
  return `${task.taskId || "任务"}：${task.model || "-"} / ${task.status || "queued"}`;
}

function getNodeTitle(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  return getWorkflowNode(workflow, nodeId)?.title ?? nodeId;
}

function getNodeDisplayLabel(kind: Exclude<WorkflowNodeKind, "start" | "end">) {
  return nodeKindMeta[kind].label;
}

function buildDirectorDeskContext(workflow: WorkflowDocument, nodeId: WorkflowNodeId): DirectorDeskContext {
  const directorNode = getWorkflowNode(workflow, nodeId);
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
    route: directorNode?.directorRoute,
    project: directorNode?.directorProject,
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
    .filter((edge) => edge.kind !== "result")
    .map((edge) => getWorkflowNode(workflow, edge.target.nodeId))
    .find(Boolean);

  return targetNode?.title ?? "下游分镜";
}

export function getMutableDownstreamVideoNodeIds(workflow: WorkflowDocument, nodeId: WorkflowNodeId) {
  const result: WorkflowNodeId[] = [];
  const seen = new Set<WorkflowNodeId>([nodeId]);
  const queue = getWorkflowNodeEdges(workflow, nodeId).outgoing
    .filter((edge) => edge.kind !== "result")
    .map((edge) => edge.target.nodeId);

  while (queue.length > 0) {
    const currentNodeId = queue.shift();
    if (!currentNodeId || seen.has(currentNodeId)) continue;

    seen.add(currentNodeId);
    const node = getWorkflowNode(workflow, currentNodeId);
    if (!node) continue;

    if (node.kind === "video") {
      if (!node.directorExport) result.push(node.id);
      continue;
    }

    queue.push(...getWorkflowNodeEdges(workflow, currentNodeId).outgoing
      .filter((edge) => edge.kind !== "result")
      .map((edge) => edge.target.nodeId));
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

function isRenderableNode(node: WorkflowNode) {
  return node.visible !== false && node.kind !== "start" && node.kind !== "end";
}

function isInteractiveElement(target: EventTarget) {
  return target instanceof HTMLElement && Boolean(target.closest("button,a,input,textarea,select,[contenteditable=true],[data-rich-text-input],[data-node-local-composer],[data-menu]"));
}

function isBlankCanvasEvent(event: React.MouseEvent<HTMLElement>) {
  const target = event.target;
  return target instanceof HTMLElement && !target.closest("[data-node-card],[data-menu],[data-node-local-composer],button,a,input,textarea,select,[contenteditable=true],[data-rich-text-input]");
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
    text: { x: 80, y: 320 },
    audio: { x: 1044, y: 520 },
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

function renderMiniPreview(
  node: WorkflowNode,
  previewTone: string,
  template: ReturnType<typeof getWorkflowNodeTemplate>,
  onTryAction: (action: TryActionKind) => void,
) {
  const assets = node.preview.assets ?? [];
  const primaryAsset = assets[0];
  const previewText = node.content?.kind === "text" ? getTextContentPlainText(node.content) || node.preview.text : node.preview.text;

  // Check if node has actual generated/entered content
  const hasContent = (() => {
    const c = node.content;
    if (!c) return !!(assets.length || previewText);
    if (c.kind === "image") return !!(c.url || c.base64 || (c as { urls?: string[] }).urls?.length);
    if (c.kind === "video") return !!(c.videoUrl);
    if (c.kind === "audio") return !!((c as { audioUrl?: string }).audioUrl || c.base64);
    if (c.kind === "text") return !!(getTextContentPlainText(c).trim());
    return !!(assets.length || previewText);
  })();

  // Empty state: big centered type icon + "尝试:" gradient actions
  if (!hasContent && template && template.tryActions.length > 0) {
    const tryIcons: Record<TryActionKind, ComponentType<{ className?: string }>> = {
      "open-text-editor": FileText,
      "create-video": Film,
      "create-image": ImageIcon,
      "create-audio": Volume2,
      "audio-to-video": Film,
    };
    const TypeIcon = node.kind === "audio" ? Music : nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">]?.icon;
    return (
      <div className="flex size-full flex-col bg-[#191b1e] p-2.5 pb-2">
        <div className="flex flex-1 items-center justify-center">
          {TypeIcon && <TypeIcon className="size-8 text-white/10" />}
        </div>
        <div>
          <span className="text-[10px] text-[#6b7079]">尝试：</span>
          <div className="mt-0.5 space-y-0.5">
            {template.tryActions.map((action) => {
              const ActionIcon = tryIcons[action.action];
              return (
                <button key={action.label} type="button" className="flex w-full items-center gap-1.5 rounded px-0.5 py-0.5 text-left hover:bg-white/5" onClick={(e) => { e.stopPropagation(); onTryAction(action.action); }}>
                  {ActionIcon && <ActionIcon className="size-3 shrink-0 text-white/40" />}
                  <span className={`bg-gradient-to-r ${action.gradient} bg-clip-text text-[11px] font-medium text-transparent`}>{action.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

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
    if (primaryAsset) {
      return <div className="relative size-full overflow-hidden bg-[#191b1e]"><img src={primaryAsset} alt="" className="size-full object-cover" /></div>;
    }
    return <div className={`relative grid size-full place-items-center overflow-hidden bg-gradient-to-br ${previewTone} text-[10px] font-semibold text-white/45`}><div className="absolute inset-0 bg-[radial-gradient(circle_at_68%_24%,rgba(255,255,255,0.22),transparent_18%)]" /><span className="relative">上传参考</span></div>;
  }

  if (node.preview.kind === "video") {
    return (
      <div className={`relative size-full overflow-hidden bg-gradient-to-br ${previewTone}`}>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_60%_26%,rgba(255,255,255,0.24),transparent_16%)]" />
        <span className="absolute inset-0 grid place-items-center bg-black/12 text-white/75"><Film className="size-5 drop-shadow" /></span>
      </div>
    );
  }

  return (
    <div className={`flex size-full flex-col justify-between bg-gradient-to-br ${previewTone} p-2.5`}>
      <p className="line-clamp-3 text-[11px] leading-[17px] text-white/72">{previewText ?? node.summary}</p>
      <span className="text-[9px] font-black uppercase tracking-[0.12em] text-white/36">{node.preview.caption}</span>
    </div>
  );
}
  const assets = node.preview.assets ?? [];
  const primaryAsset = assets[0];
  const previewText = node.content?.kind === "text" ? getTextContentPlainText(node.content) || node.preview.text : node.preview.text;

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
      <p className="line-clamp-3 text-[11px] leading-[17px] text-white/72">{previewText ?? node.summary}</p>
      <span className="text-[9px] font-black uppercase tracking-[0.12em] text-white/36">{node.preview.caption}</span>
    </div>
  );
}



