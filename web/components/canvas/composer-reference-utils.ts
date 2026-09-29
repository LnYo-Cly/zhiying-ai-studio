import type { ComposerModality, ComposerReference, ComposerReferenceSlot } from "@/lib/zhiying/studio-agent/types";
import { getImageContentAssets, type WorkflowEdge, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { VideoGenerationType } from "@/lib/zhiying/workflow-model";
import type { ComposerReferenceCard } from "./composer-reference-cards";

const KIND_LABELS: Record<ComposerModality, string> = { text: "文本", image: "图片", video: "视频", audio: "音频" };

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
  return incoming.map((edge, index) => {
    const sourceNode = nodes.get(edge.source.nodeId);
    const sourceKind = getComposerModality(sourceNode?.kind ?? "text");
    const ordinal = edge.referenceOrdinal ?? index + 1;
    const reference: ComposerReference = {
      referenceId: `edge:${edge.id}`,
      sourceNodeId: edge.source.nodeId,
      sourceNodeKind: sourceKind,
      edgeId: edge.id,
      slot: getReferenceSlot(sourceKind, targetKind, ordinal),
      ordinal,
    };
    return {
      ...reference,
      sourceTitle: sourceNode?.title ?? "未命名节点",
      sourceKindLabel: KIND_LABELS[sourceKind],
      previewUrl: getPreviewUrl(sourceNode),
      previewAssetId: getPreviewAssetId(sourceNode),
      note: dutyNotes.get(edge.source.nodeId),
    };
  });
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

type MaterialSource = Pick<ComposerReference, "sourceNodeId" | "sourceNodeKind"> & { sourceTitle?: string; note?: string };

/** G9 智能引用：把入边引用节点压成一行「类型+语义标题」素材清单（与显式 @ 引用并存，不替换）。
 *  LibTV1.5：素材职责 note 随条目进摘要（「图片1 定义身材比例…」），告诉模型每张参考图管什么。 */
export function buildMaterialSummary(references: MaterialSource[]): string {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const reference of references) {
    if (seen.has(reference.sourceNodeId)) continue;
    seen.add(reference.sourceNodeId);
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
