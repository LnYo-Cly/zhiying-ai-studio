import type { ComponentType } from "react";
import {
  Box,
  Boxes,
  Clapperboard,
  FileText,
  Film,
  ImageIcon,
  Type,
  UserRound,
  Volume2,
} from "lucide-react";
import type {
  DirectorReferenceVideoMeta,
  DirectorProjectSnapshot,
  WorkflowEdgeKind,
  WorkflowNodeId,
  WorkflowNodeKind,
  WorkflowPortSide,
  WorkflowPoint,
  WorkflowDocument,
  WorkflowEdgeId,
} from "@/lib/zhiying/workflow-model";
import { serializeWorkflow } from "@/lib/zhiying/workflow-model";
import type { Route } from "@/lib/zhiying/route-editor";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";

export type PersistenceState = "loading" | "resolving" | "saving" | "saved" | "offline" | "conflict" | "error";

export function getPersistenceLabel(state: PersistenceState) {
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

export function workspaceFingerprintOf(workflow: WorkflowDocument, worldbook: WorldbookDocument) {
  return `${serializeWorkflow(workflow)}\u0000${JSON.stringify(worldbook)}`;
}

export function isWorkspaceTransportError(error: unknown) {
  return typeof (error as { status?: unknown } | null)?.status !== "number";
}

export function canvasProjectTitle(prompt: string) {
  const title = prompt.replace(/\s+/gu, " ").trim();
  if (!title) return "未命名项目";
  return title.length <= 40 ? title : `${title.slice(0, 39)}...`;
}

export type ConnectionDraft = {
  nodeId: WorkflowNodeId;
  side: WorkflowPortSide;
  replaceEdgeId?: WorkflowEdgeId;
};

export type DragDraft = {
  nodeId: WorkflowNodeId;
  title: string;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
  moved: boolean;
};

export type ResizeDraft = {
  nodeId: WorkflowNodeId;
  title: string;
  startClientX: number;
  startClientY: number;
  startWidth: number;
  startHeight: number;
  moved: boolean;
};

export type PanDraft = {
  startClientX: number;
  startClientY: number;
  startPanX: number;
  startPanY: number;
  moved: boolean;
};

export type DirectorDeskCapture = {
  dataUrl: string;
  fileName: string;
};

export type DirectorDeskReferenceVideo = Omit<DirectorReferenceVideoMeta, "availableInSession" | "videoUrl"> & {
  exportId: string;
  blob: Blob;
};

export type DirectorDeskInput = {
  id: WorkflowNodeId;
  kind: WorkflowNodeKind;
  title: string;
  summary: string;
  assets: string[];
};

export type DirectorDeskContext = {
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

export type DirectorDeskState = {
  nodeId: WorkflowNodeId;
};

export type DirectorDeskExportReceipt = {
  exportId: string;
  ok: boolean;
  message: string;
};

export type StorageUploadResponse = {
  ok?: boolean;
  url?: unknown;
  error?: unknown;
};

export type ConnectionPreview = {
  nodeId: WorkflowNodeId;
  side: WorkflowPortSide;
  x: number;
  y: number;
};

export type QuickConnectRequest = {
  anchorNodeId: WorkflowNodeId;
  anchorSide: WorkflowPortSide;
  position: WorkflowPoint;
};

export const canvasHelp = "先点输出口，再点输入口；也可以反过来。";
// LibTV §11.1: screen spacing = max(16px, 16px * zoom); dot radius ~ 0.5px * zoom.
export const CANVAS_GRID_SIZE = 16;
export const CANVAS_DOT_RADIUS_BASE = 0.5;
export const CANVAS_MIN_ZOOM = 0.1;
export const CANVAS_MAX_ZOOM = 8;
export const CANVAS_ZOOM_STEP = 0.1;
export const CANVAS_DESKTOP_FIT_ZOOM = 0.9;
// LibTV §11.1: zoom presets shown in the lower-left zoom menu.
export const CANVAS_ZOOM_PRESETS = [0.5, 1, 8] as const;
export const DEFAULT_CANVAS_PAN = { x: 96, y: 72 };
export const NODE_MENU_VISUAL_HEIGHT = 404;
export const TEXT_NODE_MIN_WIDTH = 350;
export const TEXT_NODE_MIN_HEIGHT = 200;

export type CanvasView = { panX: number; panY: number; zoom: number };

// LibTV §11.6: programmatic viewport transitions use a cancelable rAF tween.
// Direct pointer/wheel/minimap navigation stays un-animated and pointer-locked.
// This is the small dependency-free equivalent of D3's interpolateZoom: the
// interpolation happens in visible-world center/width space, not independently
// on screen x/y/zoom, so the focal point follows the same smooth path as LibTV.
export function easeCubicInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function interpolateCanvasView(from: CanvasView, to: CanvasView, viewportWidth: number, viewportHeight: number): (t: number) => CanvasView {
  const width = Math.max(1, viewportWidth);
  const height = Math.max(1, viewportHeight);
  const fromZoom = Math.max(CANVAS_MIN_ZOOM, from.zoom || 1);
  const toZoom = Math.max(CANVAS_MIN_ZOOM, to.zoom || 1);
  const fromView = [(width / 2 - from.panX) / fromZoom, (height / 2 - from.panY) / fromZoom, width / fromZoom] as const;
  const toView = [(width / 2 - to.panX) / toZoom, (height / 2 - to.panY) / toZoom, width / toZoom] as const;
  const dx = toView[0] - fromView[0];
  const dy = toView[1] - fromView[1];
  const distanceSquared = dx * dx + dy * dy;
  const rho = Math.SQRT2;
  const rhoSquared = rho * rho;
  const rhoFourth = rhoSquared * rhoSquared;
  const interpolateZoom = distanceSquared < 1e-12
    ? (t: number) => {
        const u = Math.log(toView[2] / fromView[2]) / rho;
        return [fromView[0] + t * dx, fromView[1] + t * dy, fromView[2] * Math.exp(rho * t * u)] as const;
      }
    : (() => {
        const distance = Math.sqrt(distanceSquared);
        const b0 = (toView[2] * toView[2] - fromView[2] * fromView[2] + rhoFourth * distanceSquared) / (2 * fromView[2] * rhoSquared * distance);
        const b1 = (toView[2] * toView[2] - fromView[2] * fromView[2] - rhoFourth * distanceSquared) / (2 * toView[2] * rhoSquared * distance);
        const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
        const u = (Math.log(Math.sqrt(b1 * b1 + 1) - b1) - r0) / rho;
        return (t: number) => {
          const s = t * u;
          const coshR0 = Math.cosh(r0);
          const tanh = Math.tanh(rho * s + r0);
          const sinhR0 = Math.sinh(r0);
          const centerOffset = fromView[2] / (rhoSquared * distance) * (coshR0 * tanh - sinhR0);
          return [fromView[0] + centerOffset * dx, fromView[1] + centerOffset * dy, fromView[2] * coshR0 / Math.cosh(rho * s + r0)] as const;
        };
      })();

  return (t: number): CanvasView => {
    const [centerX, centerY, worldWidth] = interpolateZoom(easeCubicInOut(t));
    const zoom = width / Math.max(1e-6, worldWidth);
    return {
      panX: width / 2 - centerX * zoom,
      panY: height / 2 - centerY * zoom,
      zoom,
    };
  };
}

export const nodeKindMeta = {
  character: { label: "角色", icon: UserRound, port: "bg-[#35c6d8]", badge: "border-[#215d66] bg-[#15383d] text-[#8debf2]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#53d7e3] ring-2 ring-[#35c6d8]/20", preview: "from-[#15383d] to-[#202225]" },
  scene: { label: "场景", icon: Boxes, port: "bg-[#4ac994]", badge: "border-[#245b48] bg-[#17362d] text-[#93e9bf]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#55d7a3] ring-2 ring-[#4ac994]/20", preview: "from-[#17362d] to-[#202225]" },
  shot: { label: "分镜", icon: Clapperboard, port: "bg-[#9a7cf5]", badge: "border-[#514078] bg-[#2b2146] text-[#c9baff]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#ae98ff] ring-2 ring-[#9a7cf5]/20", preview: "from-[#2b2146] to-[#202225]" },
  image: { label: "图片", icon: ImageIcon, port: "bg-[#e7ad3c]", badge: "border-[#6d5224] bg-[#3b2b12] text-[#f7d995]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#f0c65f] ring-2 ring-[#e7ad3c]/20", preview: "from-[#3b2b12] to-[#202225]" },
  director: { label: "3D", icon: Box, port: "bg-[#9ca3af]", badge: "border-[#4b5058] bg-[#2b2e33] text-[#d9dde3]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#c6cbd2] ring-2 ring-white/10", preview: "from-[#2b2e33] to-[#202225]" },
  video: { label: "视频", icon: Film, port: "bg-[#a875f4]", badge: "border-[#5b3d86] bg-[#34224d] text-[#d6b8ff]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#bd8cff] ring-2 ring-[#a875f4]/20", preview: "from-[#34224d] to-[#202225]" },
  script: { label: "思考", icon: Type, port: "bg-[#9298a3]", badge: "border-[#444951] bg-[#292c31] text-[#d1d4da]", shell: "border-[#35383e] bg-[#202225]", selected: "border-[#b5bac4] ring-2 ring-[#9298a3]/20", preview: "from-[#292c31] to-[#202225]" },
  text: { label: "文本", icon: FileText, port: "bg-[#7dd3fc]", badge: "border-[#3a5a73] bg-[#1e3a4a] text-[#bae6fd]", shell: "border-[#525252] bg-[#262626]", selected: "border-[#a8a8a8]", preview: "from-[#1e3a4a] to-[#202225]" },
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

export const edgeKindMeta = {
  reference:  { stroke: "rgba(56,189,248,0.45)",  badge: "border-sky-200 bg-sky-50 text-sky-600" },
  continuity: { stroke: "rgba(56,189,248,0.75)",  badge: "border-sky-300 bg-sky-100 text-sky-700" },
  compose:    { stroke: "rgba(56,189,248,0.40)",  badge: "border-sky-200 bg-sky-50 text-sky-500" },
  result:     { stroke: "rgba(56,189,248,0.70)",  badge: "border-sky-300 bg-sky-100 text-sky-700" },
} satisfies Record<WorkflowEdgeKind, { stroke: string; badge: string }>;

