import type { ComponentType } from "react";
import {
  BarChart3,
  BookOpen,
  Box,
  Boxes,
  Clapperboard,
  Code,
  FileText,
  Film,
  Frame,
  Globe,
  ImageIcon,
  Images,
  Mountain,
  Palette,
  PenTool,
  Repeat,
  ScanLine,
  ScanSearch,
  Scissors,
  Settings2,
  Sparkles,
  Table,
  Type,
  UserRound,
  Volume2,
} from "lucide-react";
import type {
  AnyWorkflowNodeKind,
  DirectorReferenceVideoMeta,
  WorkflowNodeId,
  WorkflowNodeKind,
  WorkflowPortSide,
  WorkflowPoint,
  WorkflowDocument,
  WorkflowEdgeId,
} from "@/lib/zhiying/workflow-model";
import { serializeWorkflow, NODE_CAPABILITIES } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";

export type PersistenceState = "loading" | "resolving" | "saving" | "saved" | "offline" | "conflict" | "error" | "unavailable";

export function getPersistenceLabel(state: PersistenceState) {
  switch (state) {
    case "loading": return "读取中";
    case "resolving": return "读取远端";
    case "saving": return "保存中";
    case "saved": return "已保存";
    case "offline": return "本地副本";
    case "conflict": return "保存冲突";
    case "error": return "保存失败";
    case "unavailable": return "无权访问";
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
  if (!title) return "未命名工作区";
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
  /** I4：按下时 Alt=true → 拖拽预览，up 提交为深拷贝副本（原件不动）。 */
  duplicate?: boolean;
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

export type MarqueeDraft = {
  startClientX: number;
  startClientY: number;
  currentClientX: number;
  currentClientY: number;
  base: WorkflowNodeId[];
  additive: boolean;
};

export type MultiDragDraft = {
  nodeIds: WorkflowNodeId[];
  startClientX: number;
  startClientY: number;
  startBoxes: Array<{ id: WorkflowNodeId; x: number; y: number }>;
  moved: boolean;
  /** I4：同 DragDraft.duplicate——整组 Alt 拖拽复制。 */
  duplicate?: boolean;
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

/** User-facing creation surface: the only kinds offered in menus and
 * quick-connect suggestions. Derived from the capability registry
 * (creatable=true) — retired kinds stay loadable as「已停用」cards. */
export const CANVAS_CREATABLE_NODE_KINDS = (Object.keys(NODE_CAPABILITIES) as WorkflowNodeKind[])
  .filter((kind) => NODE_CAPABILITIES[kind].creatable) as readonly WorkflowNodeKind[];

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
  character: { label: "角色", icon: UserRound },
  scene: { label: "场景", icon: Boxes },
  shot: { label: "分镜", icon: Clapperboard },
  image: { label: "图片", icon: ImageIcon },
  director: { label: "3D-BOX", icon: Box },
  video: { label: "视频", icon: Film },
  script: { label: "剧本", icon: Type },
  text: { label: "文本", icon: FileText },
  audio: { label: "音频", icon: Volume2 },
  "smart-clip": { label: "智能剪辑", icon: Scissors },
  // 影策对齐新增 kind（shared-foundation 契约 §6.4）。
  drawing: { label: "绘图", icon: PenTool },
  frame: { label: "背板", icon: Frame },
  markdown: { label: "Markdown", icon: BookOpen },
  svg: { label: "SVG", icon: Code },
  html: { label: "HTML", icon: Globe },
  panorama: { label: "全景", icon: Mountain },
  compare: { label: "对比", icon: Images },
  chart: { label: "图表", icon: BarChart3 },
  colorgrade: { label: "调色", icon: Palette },
  "media-conversion": { label: "转换", icon: Repeat },
  "batch-table": { label: "批量创作表", icon: Table },
  skill: { label: "技能", icon: Sparkles },
  config: { label: "生成配置", icon: Settings2 },
  "art-critique": { label: "审美批改", icon: ScanSearch },
  "frame-analysis": { label: "逐帧拉片", icon: ScanLine },
  // 退役 kind 条目保留：已停用兜底卡/assetboard/搜索仍按此露图标与标签。
} satisfies Record<AnyWorkflowNodeKind, {
  label: string;
  icon: ComponentType<{ className?: string }>;
}>;
