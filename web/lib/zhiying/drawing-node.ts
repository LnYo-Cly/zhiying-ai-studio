/**
 * 绘图节点（kind: "drawing"）的文档模型与纯逻辑助手。
 * 不依赖 tldraw：编辑器快照以 JSON 字符串承载，序列化/反序列化在这里收口；
 * produces:"image" 的真实 PNG 经 DRAWING_SAVE_EVENT 交由整合层落下游引用。
 */
import type { NodeContent, WorkflowNodeId } from "./workflow-types";

/** 绘图文档：content.kind === "drawing" 时 data 载荷的具名形态。 */
export interface DrawingDocument {
  /** tldraw store 快照（JSON 字符串），往返编辑的唯一事实。 */
  snapshot?: string;
  /** 最近一次导出的 PNG 预览（data URL 或持久化投递地址）。 */
  previewUrl?: string;
  /** 图形数（当前页）。 */
  shapeCount: number;
  /** 页数。 */
  pageCount: number;
}

/** 编辑器「保存」回传：文档 + 可选真实 PNG（有图形时存在）。 */
export interface DrawingSaveResult {
  document: DrawingDocument;
  blob?: Blob;
}

/** 保存事件名：叶子组件派发、整合层监听写回节点并持久化 PNG。 */
export const DRAWING_SAVE_EVENT = "zhiying:drawing-save";

export interface DrawingSaveDetail {
  nodeId: WorkflowNodeId;
  document: DrawingDocument;
  blob?: Blob;
}

/** 尚未落笔的文档哨兵。 */
export function emptyDrawingDocument(): DrawingDocument {
  return { shapeCount: 0, pageCount: 0 };
}

/** 无图形即空（快照存在但没画东西同样算空）。 */
export function isDrawingEmpty(doc: DrawingDocument | null | undefined): boolean {
  return !doc || doc.shapeCount <= 0;
}

/** 「N 个图形 · M 个页面」摘要。 */
export function drawingSummary(doc: DrawingDocument): string {
  return `${doc.shapeCount} 个图形 · ${doc.pageCount} 个页面`;
}

/** 快照序列化：getSnapshot 返回值 → 可持久化字符串。 */
export function serializeDrawingSnapshot(snapshot: unknown): string | undefined {
  if (snapshot == null) return undefined;
  return JSON.stringify(snapshot);
}

/** 快照反序列化：读回 loadSnapshot 所需对象；非法输入返回 null。 */
export function parseDrawingSnapshot(raw: string | null | undefined): unknown | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/** PNG base64 → 预览 data URL。 */
export function pngDataUrl(base64: string): string {
  return `data:image/png;base64,${base64}`;
}

/** 从 node.content.data 读绘图文档；载荷不是对象返回 null，缺字段按 0 兜底。 */
export function readDrawingDocument(data: unknown): DrawingDocument | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  return {
    snapshot: typeof record.snapshot === "string" && record.snapshot ? record.snapshot : undefined,
    previewUrl: typeof record.previewUrl === "string" && record.previewUrl ? record.previewUrl : undefined,
    shapeCount: typeof record.shapeCount === "number" && Number.isFinite(record.shapeCount) ? record.shapeCount : 0,
    pageCount: typeof record.pageCount === "number" && Number.isFinite(record.pageCount) ? record.pageCount : 0,
  };
}

/** 文档 → NodeContent 的 drawing 分支（整合层写回节点用）。 */
export function toDrawingNodeContent(doc: DrawingDocument): NodeContent {
  return {
    kind: "drawing",
    data: {
      ...(doc.snapshot ? { snapshot: doc.snapshot } : {}),
      ...(doc.previewUrl ? { previewUrl: doc.previewUrl } : {}),
      shapeCount: doc.shapeCount,
      pageCount: doc.pageCount,
    },
  };
}
