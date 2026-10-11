import type { ComposerModality, ComposerReference, ComposerReferenceSlot } from "@/lib/zhiying/studio-agent/types";
import { nodeCapability, type NodeResourceKind } from "@/lib/zhiying/node-capability-registry";
import { getImageContentAssets, getTextContentPlainText, type WorkflowEdge, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { readSkillSnapshot, skillContextText } from "@/lib/zhiying/skill-config-nodes";
import type { VideoGenerationType } from "@/lib/zhiying/workflow-model";
import type { ComposerEdgeToken } from "./composer-mention-extension";
import { displayNodeText } from "@/lib/zhiying/display-nodes";
import type { ComposerReferenceCard } from "./composer-reference-cards";

const KIND_LABELS: Record<ComposerModality, string> = { text: "文本", image: "图片", video: "视频", audio: "音频" };

/** I 引用语法：行内 @token 的类型标签按源 produces 资源定（图片1/文本1/成片1…）。 */
const RESOURCE_TOKEN_LABELS: Record<NodeResourceKind, string> = {
  text: "文本",
  image: "图片",
  video: "视频",
  audio: "音频",
  timeline: "成片",
  scene3d: "场景",
};

/** 源节点产出的资源类型；无能力条目（退役/未知 kind）返回 null。 */
export function referenceResourceKind(node: WorkflowNode | undefined): NodeResourceKind | null {
  return nodeCapability(node?.kind)?.produces ?? null;
}

/** token 标签：@图片1 中的「图片1」。无资源类型时退回「素材」。 */
export function referenceTokenLabel(node: WorkflowNode | undefined, ordinal: number): string {
  const resource = referenceResourceKind(node);
  return `${resource ? RESOURCE_TOKEN_LABELS[resource] : "素材"}${ordinal}`;
}

function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : `${seconds}s`;
}

/** 卡片时长文案：视频取生成设定，音频取实测毫秒。 */
function getDurationLabel(node: WorkflowNode | undefined): string | undefined {
  const content = node?.content;
  if (content?.kind === "video" && content.settings?.durationSeconds) return formatDuration(content.settings.durationSeconds * 1000);
  if (content?.kind === "audio" && content.durationMs) return formatDuration(content.durationMs);
  return undefined;
}

/** 文本类引用卡的 1–2 行内容摘要。 */
function getTextPreview(node: WorkflowNode | undefined): string | undefined {
  // skill 快照经 skillContextText 展平（对齐影策 skillResourceText 进引用对象）。
  if (node?.kind === "skill") {
    const snapshot = readSkillSnapshot(node);
    if (snapshot) return skillContextText(snapshot).replace(/\s+/g, " ").trim() || undefined;
  }
  // markdown/svg/html 的 produces 是 text，但内容落在 content.data.source 而非 text 分支。
  const plain = (node ? displayNodeText(node) : "") || getTextContentPlainText(node?.content);
  const trimmed = plain.replace(/\s+/g, " ").trim();
  return trimmed || undefined;
}

export function getPreviewUrl(node: WorkflowNode | undefined) {
  if (node?.content?.kind === "image") {
    return getImageContentAssets(node.content.urls)[node.content.selectedIndex ?? 0]?.url || node.content.url || node.content.base64;
  }
  if (node?.content?.kind === "video") return node.content.thumbnailUrl;
  return undefined;
}

/** 引用卡缩略图对应的稳定资产 id：previewUrl 是时效签名地址，续签靠它（+URL 反推兜底）。 */
export function getPreviewAssetId(node: WorkflowNode | undefined): string | undefined {
  const content = node?.content;
  if (content?.kind === "image") return content.assetIds?.[content.selectedIndex ?? 0] || content.assetIds?.[0];
  if (content?.kind === "video" || content?.kind === "audio") return content.assetIds?.[0];
  if (content?.kind === "character") return content.profile.previewAssetId;
  return undefined;
}

export function getComposerModality(kind: WorkflowNode["kind"]): ComposerModality {
  return kind === "image" || kind === "video" || kind === "audio" ? kind : "text";
}

export function getReferenceSlot(source: ComposerModality, target: ComposerModality, ordinal: number, generationType?: VideoGenerationType): ComposerReferenceSlot {
  if (target === "video") {
    if (source === "image") {
      if (generationType === "image-to-video") return "image";
      if (generationType === "first-frame") return "first-frame";
      if (generationType === "first-last-frame") return ordinal === 1 ? "first-frame" : ordinal === 2 ? "last-frame" : "reference";
      if (generationType === "multi-reference") return "reference";
      return "reference";
    }
    if (source === "audio") return "audio";
    if (source === "video") return "motion";
    return "text";
  }
  if (target === "image") return source === "text" ? "text" : "reference";
  if (target === "audio") return source === "text" ? "text" : "voice";
  if (source === "image") return "image";
  if (source === "audio") return "audio";
  return source === "text" ? "text" : "reference";
}

export function getIncomingComposerReferences(node: WorkflowNode, edges: WorkflowEdge[], nodes: Map<string, WorkflowNode>): ComposerReferenceCard[] {
  const incoming = edges.filter((edge) => edge.target.nodeId === node.id);
  const targetKind = getComposerModality(node.kind);
  // LibTV1.5 素材职责：视频节点 content.references[].note 按来源节点回贴到引用卡。
  const dutyNotes = new Map(
    (node.content?.kind === "video" ? node.content.references ?? [] : [])
      .filter((ref) => ref.nodeId && ref.note?.trim())
      .map((ref) => [ref.nodeId!, ref.note!.trim()]),
  );
  // I 引用语法：序号按资源类型（源 produces）各自单调递增。存量旧边的
  // referenceOrdinal 是目标级全局号——保持原值不重排（spec：删边编号不漂移）。
  return incoming.map((edge, index) => {
    const sourceNode = nodes.get(edge.source.nodeId);
    const sourceKind = getComposerModality(sourceNode?.kind ?? "text");
    const ordinal = edge.referenceOrdinal ?? index + 1;
    const tokenLabel = referenceTokenLabel(sourceNode, ordinal);
    const reference: ComposerReference = {
      referenceId: `edge:${edge.id}`,
      sourceNodeId: edge.source.nodeId,
      sourceNodeKind: sourceKind,
      edgeId: edge.id,
      slot: getReferenceSlot(sourceKind, targetKind, ordinal),
      ordinal,
      assetId: getPreviewAssetId(sourceNode),
    };
    return {
      ...reference,
      sourceTitle: sourceNode?.title ?? "未命名节点",
      sourceKindLabel: KIND_LABELS[sourceKind],
      tokenLabel,
      resourceKind: referenceResourceKind(sourceNode) ?? undefined,
      nodeKind: sourceNode?.kind,
      badgeLabel: `${tokenLabel.replace(/\d+$/, "").slice(0, 1)}${ordinal}`,
      previewUrl: getPreviewUrl(sourceNode),
      previewAssetId: getPreviewAssetId(sourceNode),
      textPreview: getTextPreview(sourceNode),
      durationLabel: getDurationLabel(sourceNode),
      note: dutyNotes.get(edge.source.nodeId),
    };
  });
}

/** 入边 → 行内 @token 清单（两个 composer 共用，与引用卡同一编号真源）。 */
export function referenceEdgeTokens(references: ComposerReferenceCard[]): ComposerEdgeToken[] {
  return references
    .filter((r): r is ComposerReferenceCard & { edgeId: string } => Boolean(r.edgeId))
    .map((r) => ({ edgeId: r.edgeId, nodeId: r.sourceNodeId, kind: r.sourceNodeKind, label: r.tokenLabel ?? `${r.sourceKindLabel}${r.ordinal}` }));
}

/** AutoLink 候选 = 已连接引用；kind 用 produces 资源类型，别名与 @token 同真源。 */
export function referenceAutolinkItems(references: ComposerReferenceCard[]) {
  return references.map((r) => ({ id: r.sourceNodeId, nodeId: r.sourceNodeId, kind: r.resourceKind ?? r.sourceNodeKind, title: r.sourceTitle, ordinal: r.ordinal }));
}

export function remapComposerReferenceSlots(
  references: ComposerReferenceCard[],
  target: ComposerModality,
  generationType?: VideoGenerationType,
) {
  return references.map((reference) => ({
    ...reference,
    slot: getReferenceSlot(reference.sourceNodeKind, target, reference.ordinal, generationType),
  }));
}

type MaterialSource = Pick<ComposerReference, "sourceNodeId" | "sourceNodeKind"> & { sourceTitle?: string; note?: string; nodeKind?: string; textPreview?: string };

/** G9 智能引用：把入边引用节点压成一行「类型+语义标题」素材清单（与显式 @ 引用并存，不替换）。
 *  LibTV1.5：素材职责 note 随条目进摘要（「图片1 定义身材比例…」），告诉模型每张参考图管什么。 */
export function buildMaterialSummary(references: MaterialSource[]): string {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const reference of references) {
    if (seen.has(reference.sourceNodeId)) continue;
    seen.add(reference.sourceNodeId);
    // skill 快照正文随摘要进提示词（300 字封顶防膨胀；其余 text 节点沿用标题行，
    // 内容内联是另一个产品决策，不在此顺手改）。
    if (reference.nodeKind === "skill" && reference.textPreview?.trim()) {
      const snippet = reference.textPreview.trim().slice(0, 300);
      items.push(snippet);
      if (items.length >= 6) break;
      continue;
    }
    const kind = KIND_LABELS[reference.sourceNodeKind] ?? "素材";
    const title = reference.sourceTitle?.trim() || "未命名节点";
    const note = reference.note?.trim();
    items.push(note ? `${kind}「${title}」（${note}）` : `${kind}「${title}」`);
    if (items.length >= 6) break;
  }
  return items.length ? `素材：${items.join("、")}` : "";
}

/** 素材清单前置于 prompt 一行；无引用/清单为空时原样返回（不污染提示词）。 */
export function withMaterialSummary(prompt: string | undefined, references: MaterialSource[]): string | undefined {
  const summary = buildMaterialSummary(references);
  const body = prompt?.trim();
  if (!summary) return body || undefined;
  return body ? `${summary}\n${body}` : summary;
}
