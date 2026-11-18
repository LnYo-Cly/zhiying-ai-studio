import { getImageContentUrls, getTextContentPlainText, type NodeGroup, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { readShotClaim, type ShotClaim } from "@/lib/zhiying/shot-claim";

export const STORYBOARD_COLUMN_ORDER = ["audio", "text", "image", "video"] as const;

export type StoryboardColumnKind = typeof STORYBOARD_COLUMN_ORDER[number];

export type StoryboardItem = {
  id: string;
  nodeId: WorkflowNodeId;
  nodeTitle: string;
  title: string;
  kind: StoryboardColumnKind;
  sourceIndex: number;
  url?: string;
  thumbnailUrl?: string;
  text?: string;
  metadata: string[];
  assetId?: string;
  fileName?: string;
  /** 分镜组成员在组顺序中的镜头序号（1 起）；非分镜组成员无此字段。 */
  shotNumber?: number;
  /** C4 镜头认领（config.shotClaim 的只读投影；未认领为 null）。 */
  shotClaim?: ShotClaim | null;
  /** 锁定节点的认领/指派操作禁用（防误改边界）。 */
  locked?: boolean;
  placeholder: boolean;
};

export type StoryboardColumn = {
  kind: StoryboardColumnKind;
  label: string;
  items: StoryboardItem[];
};

const COLUMN_LABELS: Record<StoryboardColumnKind, string> = {
  audio: "音频",
  text: "文本",
  image: "图片",
  video: "视频",
};

type MediaContent = Extract<NonNullable<WorkflowNode["content"]>, { kind: "image" | "video" | "audio" }>;

export type StoryboardSource = Pick<WorkflowDocument, "nodes" | "groups"> | readonly WorkflowNode[];

export function deriveStoryboardColumns(source: StoryboardSource): StoryboardColumn[] {
  const nodes: readonly WorkflowNode[] = "nodes" in source ? source.nodes : source;
  const groups: readonly NodeGroup[] = "nodes" in source ? source.groups ?? [] : [];
  const ordered = orderStoryboardNodes(nodes, groups);
  const shotNumbers = storyboardShotNumbers(ordered, groups);
  return STORYBOARD_COLUMN_ORDER.flatMap((kind) => {
    const items = ordered
      .filter((node) => node.visible !== false && node.kind === kind)
      .flatMap((node) => buildNodeItems(node, kind))
      .map((item) => {
        const shotNumber = shotNumbers.get(item.nodeId);
        return shotNumber ? { ...item, shotNumber } : item;
      });
    return items.length ? [{ kind, label: COLUMN_LABELS[kind], items }] : [];
  });
}

/**
 * 分镜组顺序：storyboard 组按 groups 数组先后（创建顺序），组内先按 order、再把 order 遗漏的
 * 成员按 nodeIds 补在后面；order 里已不属于该组或已删除的 id 忽略。不属于任何分镜组的节点
 * 保持 nodes 原顺序排在最后。没有分镜组时原样返回，行为与接入分镜组前一致。
 */
export function orderStoryboardNodes(nodes: readonly WorkflowNode[], groups: readonly NodeGroup[] = []): readonly WorkflowNode[] {
  const storyboardGroups = storyboardGroupsOf(groups);
  if (!storyboardGroups.length) return nodes;

  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const placed = new Set<WorkflowNodeId>();
  const ordered: WorkflowNode[] = [];
  for (const group of storyboardGroups) {
    const memberIds = new Set(group.nodeIds);
    for (const id of [...(group.order ?? []), ...group.nodeIds]) {
      if (!memberIds.has(id) || placed.has(id)) continue;
      const node = nodesById.get(id);
      if (!node) continue;
      placed.add(id);
      ordered.push(node);
    }
  }
  for (const node of nodes) if (!placed.has(node.id)) ordered.push(node);
  return ordered;
}

/** 镜头序号：按已排序节点在分镜组成员中的出现次序，1 起。 */
function storyboardShotNumbers(nodes: readonly WorkflowNode[], groups: readonly NodeGroup[]): ReadonlyMap<WorkflowNodeId, number> {
  const memberIds = new Set(storyboardGroupsOf(groups).flatMap((group) => group.nodeIds));
  const numbers = new Map<WorkflowNodeId, number>();
  for (const node of nodes) {
    if (memberIds.has(node.id) && !numbers.has(node.id)) numbers.set(node.id, numbers.size + 1);
  }
  return numbers;
}

function storyboardGroupsOf(groups: readonly NodeGroup[]): NodeGroup[] {
  return groups.filter((group) => group.kind === "storyboard");
}

function buildNodeItems(node: WorkflowNode, kind: StoryboardColumnKind): StoryboardItem[] {
  if (kind === "text") return [buildTextItem(node)];

  const content = node.content?.kind === kind ? node.content as MediaContent : undefined;
  const sources = kind === "image"
    ? uniqueSources([
      ...(content?.kind === "image" ? getImageContentUrls(content.urls) : []),
      content?.kind === "image" ? content.url : undefined,
      content?.kind === "image" ? imageDataUrl(content.base64) : undefined,
      ...(node.preview.assets ?? []),
    ])
    : kind === "video"
      ? uniqueSources([content?.kind === "video" ? content.videoUrl : undefined, ...(node.preview.assets ?? [])])
      : uniqueSources([
        content?.kind === "audio" ? content.audioUrl : undefined,
        audioDataUrl(content?.kind === "audio" ? content.base64 : undefined, content?.kind === "audio" ? content.format : undefined),
        ...(node.preview.assets ?? []),
      ]);

  const assetIds = [
    ...(content?.assetIds ?? []),
    typeof node.config.assetId === "string" ? node.config.assetId : undefined,
  ].filter((value): value is string => Boolean(value));
  if (!sources.length) return [buildMediaItem(node, kind, 0, undefined, assetIds[0], content)];
  return sources.map((url, index) => buildMediaItem(node, kind, index, url, assetIds[index], content));
}

function buildTextItem(node: WorkflowNode): StoryboardItem {
  const text = (getTextContentPlainText(node.content) || node.preview.text || "").trim();
  return {
    ...baseItem(node, "text", 0),
    text: text || undefined,
    metadata: [],
    placeholder: !text,
  };
}

function buildMediaItem(
  node: WorkflowNode,
  kind: Exclude<StoryboardColumnKind, "text">,
  index: number,
  url: string | undefined,
  assetId: string | undefined,
  content: MediaContent | undefined,
): StoryboardItem {
  const hasSource = Boolean(url);
  const fileName = fileNameFromCaption(node.preview.caption, hasSource);
  const metadata = mediaMetadata(node, kind, content, fileName);
  return {
    ...baseItem(node, kind, index),
    url,
    thumbnailUrl: content?.kind === "video" ? content.thumbnailUrl : undefined,
    metadata,
    assetId,
    fileName,
    placeholder: !hasSource,
  };
}

function baseItem(node: WorkflowNode, kind: StoryboardColumnKind, index: number) {
  return {
    id: `${node.id}:${kind}:${index}`,
    nodeId: node.id,
    nodeTitle: node.title,
    title: `${node.title} - 副本${index + 1}`,
    kind,
    sourceIndex: index,
    shotClaim: readShotClaim(node),
    locked: node.locked === true,
  } as const;
}

function mediaMetadata(
  node: WorkflowNode,
  kind: Exclude<StoryboardColumnKind, "text">,
  content: MediaContent | undefined,
  fileName?: string,
) {
  const metadata: string[] = [];
  const model = content && "model" in content && typeof content.model === "string"
    ? content.model
    : configString(node, "modelId") ?? configString(node, "modelPreference");
  if (model) metadata.push(model);
  if (kind === "video" && content?.kind === "video") {
    const duration = content.settings?.durationSeconds;
    if (typeof duration === "number" && Number.isFinite(duration) && duration > 0) {
      metadata.push(`${formatNumber(duration)}秒`);
    } else if (node.directorReferenceVideo?.durationMs) {
      metadata.push(`${formatNumber(node.directorReferenceVideo.durationMs / 1000)}秒`);
    }
  }
  if (kind === "audio" && content?.kind === "audio") {
    const duration = content.durationMs;
    if (typeof duration === "number" && Number.isFinite(duration) && duration > 0) metadata.push(`${formatNumber(duration / 1000)}秒`);
  }
  if (kind === "image" || kind === "video") {
    const width = content && "width" in content && typeof content.width === "number" ? content.width : node.directorReferenceVideo?.width;
    const height = content && "height" in content && typeof content.height === "number" ? content.height : node.directorReferenceVideo?.height;
    if (width && height && width > 0 && height > 0) metadata.push(`${width}×${height}`);
  }
  if (fileName) metadata.push(fileName);
  return metadata;
}

function configString(node: WorkflowNode, key: string): string | undefined {
  const value = node.config[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function uniqueSources(values: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  return values.flatMap((value) => {
    const source = value?.trim();
    if (!source || seen.has(source)) return [];
    seen.add(source);
    return [source];
  });
}

function audioDataUrl(base64: string | undefined, format: string | undefined): string | undefined {
  if (!base64) return undefined;
  if (base64.startsWith("data:")) return base64;
  const mime = format?.includes("/") ? format : `audio/${format || "mpeg"}`;
  return `data:${mime};base64,${base64}`;
}

function imageDataUrl(base64: string | undefined): string | undefined {
  if (!base64) return undefined;
  return base64.startsWith("data:") ? base64 : `data:image/png;base64,${base64}`;
}

function fileNameFromCaption(caption: string | undefined, hasSource: boolean): string | undefined {
  const value = caption?.trim();
  if (!hasSource || !value || !/\.[a-z\d]{2,5}$/iu.test(value)) return undefined;
  return value;
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}
