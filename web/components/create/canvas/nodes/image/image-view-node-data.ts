/**
 * 图片查看类节点（panorama/compare/colorgrade）的 content.data 契约与入边物化。
 *
 * 叶子组件只拿得到 node，看不到 edges/workflow——上游图片必须由本模块
 * syncImageViewNodeInputs 在每次 workflow 变更时物化进 content.data：
 *   panorama/colorgrade: sourceUrls[0] 为源图；compare: sourceUrls[0..1] 两槽。
 * 写入是幂等 reconcile（值相同不写），由 attachImageViewNodeListeners 驱动。
 *
 * data 同时承载叶子交互状态（视角/投影/调色参数/输出图 URL），叶子经
 * zhiying:view-node-patch 事件回写。
 */
import type { NodeContent, WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { getImageContentUrls } from "@/lib/zhiying/workflow-model";
import { normalizeColorgradeParams, PANORAMA_DEFAULT_VIEW, type ColorgradeParams, type PanoramaProjection, type PanoramaView } from "./image-transform";

export const IMAGE_VIEW_NODE_KINDS = ["panorama", "compare", "colorgrade"] as const;
export type ImageViewNodeKind = (typeof IMAGE_VIEW_NODE_KINDS)[number];

export function isImageViewNodeKind(kind: string): kind is ImageViewNodeKind {
  return (IMAGE_VIEW_NODE_KINDS as readonly string[]).includes(kind);
}

export type ImageViewNodeData = {
  /** 入边物化：上游图片 URL（resolveImageAssets 主图），按 referenceOrdinal 排序。 */
  sourceUrls?: string[];
  sourceNodeIds?: string[];
  /** 上游节点标题快照（compare 槽位标签）。 */
  labels?: string[];
};

export type PanoramaData = ImageViewNodeData & {
  projection?: PanoramaProjection;
  view?: Partial<PanoramaView>;
};

export type ColorgradeData = ImageViewNodeData & {
  params?: Partial<ColorgradeParams>;
  /** 已物化的调色输出（下游/导出引用这一张，不是源图）。 */
  outputUrl?: string;
  outputAssetId?: string;
  outputAt?: string;
};

export function readImageViewData(node: WorkflowNode): ImageViewNodeData {
  const content = node.content;
  // kind 谓词即够（查看类全在 data 分支）；'data' in content 会把缺 data 键的新节点误排除。
  if (!content || !isImageViewNodeKind(content.kind)) return {};
  const data = (content as { data?: Record<string, unknown> }).data;
  if (!data || typeof data !== "object") return {};
  return data as ImageViewNodeData;
}

export function readPanoramaData(node: WorkflowNode): { sourceUrl?: string; projection: PanoramaProjection; view: PanoramaView } {
  const data = readImageViewData(node) as PanoramaData;
  const projection = data.projection === "cylindrical" ? "cylindrical" : "spherical";
  const view = data.view ?? {};
  return {
    sourceUrl: data.sourceUrls?.[0],
    projection,
    view: {
      yaw: typeof view.yaw === "number" && Number.isFinite(view.yaw) ? view.yaw : PANORAMA_DEFAULT_VIEW.yaw,
      pitch: typeof view.pitch === "number" && Number.isFinite(view.pitch) ? view.pitch : PANORAMA_DEFAULT_VIEW.pitch,
      zoom: typeof view.zoom === "number" && Number.isFinite(view.zoom) ? view.zoom : PANORAMA_DEFAULT_VIEW.zoom,
    },
  };
}

export function readColorgradeData(node: WorkflowNode): { sourceUrl?: string; params: ColorgradeParams; outputUrl?: string } {
  const data = readImageViewData(node) as ColorgradeData;
  return {
    sourceUrl: data.sourceUrls?.[0],
    params: normalizeColorgradeParams(data.params),
    outputUrl: typeof data.outputUrl === "string" && data.outputUrl ? data.outputUrl : undefined,
  };
}

export function readCompareData(node: WorkflowNode): { sourceUrls: string[]; labels: string[] } {
  const data = readImageViewData(node);
  return {
    sourceUrls: (data.sourceUrls ?? []).slice(0, 2),
    labels: (data.labels ?? []).slice(0, 2),
  };
}

/** 叶子/监听器共用的 data 合并：只改传入键，其余 data 字段（视角、输出等）原样保留。 */
export function mergeViewNodeData(content: NodeContent | undefined, patch: Record<string, unknown>): NodeContent | undefined {
  if (!content || !isImageViewNodeKind(content.kind)) return content;
  const raw = (content as { data?: Record<string, unknown> }).data;
  const base = raw && typeof raw === "object" ? raw : {};
  return { ...content, data: { ...base, ...patch } } as NodeContent;
}

export type UpstreamImageSource = { nodeId: WorkflowNodeId; url: string; label: string };

/** 上游图片主 URL：与 workflow-node-preview 的 resolveImageAssets 同一取法（content.urls→url→base64→preview.assets）。 */
export function nodePrimaryImageUrl(node: WorkflowNode): string | null {
  const content = node.content?.kind === "image" ? node.content : null;
  const urls = content ? getImageContentUrls(content.urls) : [];
  const candidates = [...urls, content?.url, content?.base64, ...(node.preview.assets ?? [])];
  for (const url of candidates) if (url) return url;
  return null;
}

/** 入边→上游图片源，按 referenceOrdinal（入边创建序）排序，去重保序。 */
export function upstreamImageSources(workflow: WorkflowDocument, nodeId: WorkflowNodeId): UpstreamImageSource[] {
  const nodeMap = new Map(workflow.nodes.map((node) => [node.id, node]));
  const incoming = workflow.edges
    .filter((edge) => edge.target.nodeId === nodeId)
    .map((edge, index) => ({ edge, index }))
    .sort((a, b) => (a.edge.referenceOrdinal ?? a.index + 1) - (b.edge.referenceOrdinal ?? b.index + 1));
  const sources: UpstreamImageSource[] = [];
  const seen = new Set<string>();
  for (const { edge } of incoming) {
    const source = nodeMap.get(edge.source.nodeId);
    if (!source) continue;
    const url = nodePrimaryImageUrl(source);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    sources.push({ nodeId: source.id, url, label: source.title || source.id });
  }
  return sources;
}

/**
 * 物化 reconcile：把 panorama/compare/colorgrade 的入边图片写进 content.data。
 * compare 取前 2 路；panorama/colorgrade 取第 1 路。值相同不触发写入（防 effect 自循环）。
 */
export function syncImageViewNodeInputs(workflow: WorkflowDocument): { workflow: WorkflowDocument; changed: boolean } {
  let changed = false;
  const nodes = workflow.nodes.map((node) => {
    if (!isImageViewNodeKind(node.kind) || node.content?.kind !== node.kind) return node;
    const sources = upstreamImageSources(workflow, node.id);
    const limit = node.kind === "compare" ? 2 : 1;
    const urls = sources.slice(0, limit).map((source) => source.url);
    const ids = sources.slice(0, limit).map((source) => source.nodeId);
    const labels = sources.slice(0, limit).map((source) => source.label);
    const data = readImageViewData(node);
    const same = (a: readonly string[] | undefined, b: readonly string[]) =>
      (a ?? []).length === b.length && b.every((value, index) => (a ?? [])[index] === value);
    if (same(data.sourceUrls, urls) && same(data.sourceNodeIds, ids) && same(data.labels, labels)) return node;
    changed = true;
    return { ...node, content: mergeViewNodeData(node.content, { sourceUrls: urls, sourceNodeIds: ids, labels }) };
  });
  if (!changed) return { workflow, changed: false };
  return { workflow: { ...workflow, updatedAt: new Date().toISOString(), nodes }, changed: true };
}
