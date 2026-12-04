import type { CreativeCatalogItem } from "@/lib/zhiying/creative-catalog-api";
import { getImageContentAssets, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { buildStyleLockSummary, type StyleLockSummary } from "./composer-style-lock";
import type { ComposerReferenceCard } from "./composer-reference-cards";

export type VisualAnchorKind = "character" | "scene" | "style" | "ref";

export interface VisualAnchorItem {
  id: string;
  kind: VisualAnchorKind;
  label: string;
  previewUrl?: string;
  constraintText: string;
  sourceNodeId?: string;
}

const CONSTRAINT_DETAIL_LIMIT = 120;
const ANCHOR_PREFIX = "视觉锚点：";

function compactText(value: string | undefined, limit = CONSTRAINT_DETAIL_LIMIT): string {
  const normalized = value?.replace(/\s+/g, " ").trim() ?? "";
  if (!normalized) return "";
  return normalized.length > limit ? `${normalized.slice(0, limit)}…` : normalized;
}

function normalizeForDedup(text: string): string {
  return text.toLowerCase().replace(/[\s，。、；：,.;:「」『』()（）[\]【】]/gu, "");
}

function nodeCoverUrl(node: WorkflowNode | undefined): string | undefined {
  const content = node?.content;
  if (content?.kind === "character") {
    return content.profile.previewUrl || content.profile.referenceImages?.[0] || node?.preview?.assets?.[0];
  }
  if (content?.kind === "scene") {
    return content.profile.referenceImages?.[0] || node?.preview?.assets?.[0];
  }
  if (content?.kind === "image") {
    return getImageContentAssets(content.urls)[content.selectedIndex ?? 0]?.url || content.url || content.base64;
  }
  return undefined;
}

function anchorFromReference(
  reference: ComposerReferenceCard,
  sourceNode: WorkflowNode | undefined,
): VisualAnchorItem | null {
  const nodeKind = sourceNode?.kind ?? reference.nodeKind;
  const note = compactText(reference.note, 80);

  if (nodeKind === "character") {
    const profile = sourceNode?.content?.kind === "character" ? sourceNode.content.profile : undefined;
    const label = profile?.name?.trim() || reference.sourceTitle?.trim() || "角色";
    const appearance = compactText(profile?.appearance);
    const details = [appearance, note].filter(Boolean).join("，");
    return {
      id: `anchor:${reference.sourceNodeId}`,
      kind: "character",
      label,
      previewUrl: nodeCoverUrl(sourceNode) ?? reference.previewUrl,
      constraintText: details ? `角色「${label}」外貌锁定：${details}` : `角色「${label}」保持面部与造型一致`,
      sourceNodeId: reference.sourceNodeId,
    };
  }

  if (nodeKind === "scene") {
    const profile = sourceNode?.content?.kind === "scene" ? sourceNode.content.profile : undefined;
    const label = profile?.location?.trim() || reference.sourceTitle?.trim() || "场景";
    const details = compactText(
      [profile?.timeOfDay, profile?.lighting, profile?.mood, note].filter(Boolean).join("，"),
    );
    return {
      id: `anchor:${reference.sourceNodeId}`,
      kind: "scene",
      label,
      previewUrl: nodeCoverUrl(sourceNode) ?? reference.previewUrl,
      constraintText: details ? `场景「${label}」环境锁定：${details}` : `场景「${label}」保持空间与光影一致`,
      sourceNodeId: reference.sourceNodeId,
    };
  }

  if (reference.slot === "style") {
    const label = reference.sourceTitle?.trim() || "风格参考";
    return {
      id: `anchor:${reference.sourceNodeId}`,
      kind: "style",
      label,
      previewUrl: reference.previewUrl ?? nodeCoverUrl(sourceNode),
      constraintText: note ? `风格参考「${label}」：${note}` : `风格参考「${label}」保持色调与质感一致`,
      sourceNodeId: reference.sourceNodeId,
    };
  }

  if (reference.sourceNodeKind === "image" || nodeKind === "image") {
    const label = reference.sourceTitle?.trim() || reference.tokenLabel || "参考图";
    return {
      id: `anchor:${reference.sourceNodeId}`,
      kind: "ref",
      label,
      previewUrl: reference.previewUrl ?? nodeCoverUrl(sourceNode),
      constraintText: note ? `视觉参考「${label}」：${note}` : `视觉参考「${label}」保持主体与构图一致`,
      sourceNodeId: reference.sourceNodeId,
    };
  }

  return null;
}

/**
 * 从入边引用节点（角色卡/场景卡/参考图）与可选风格锁定提取结构化视觉锚点。
 * 仅收录视觉一致性锚点，纯文本/音频节点不入条，保持零干扰。
 */
export function buildVisualAnchors(args: {
  references: readonly ComposerReferenceCard[];
  nodes?: readonly WorkflowNode[];
  selectedStyle?: CreativeCatalogItem | null;
  styleLock?: StyleLockSummary | string | null;
}): VisualAnchorItem[] {
  const nodeById = new Map<string, WorkflowNode>((args.nodes ?? []).map((node) => [node.id, node]));
  const seenSources = new Set<string>();
  const anchors: VisualAnchorItem[] = [];

  for (const reference of args.references) {
    if (seenSources.has(reference.sourceNodeId)) continue;
    const item = anchorFromReference(reference, nodeById.get(reference.sourceNodeId));
    if (!item) continue;
    seenSources.add(reference.sourceNodeId);
    anchors.push(item);
  }

  const styleSummary: StyleLockSummary | null = typeof args.styleLock === "string"
    ? (args.styleLock.trim()
      ? {
          id: "style:inline",
          label: compactText(args.styleLock, 18),
          constraintText: `画风锁定：${compactText(args.styleLock)}`,
        }
      : null)
    : (args.styleLock ?? buildStyleLockSummary(args.selectedStyle));

  if (styleSummary && !anchors.some((item) => item.id === styleSummary.id)) {
    anchors.push({
      id: styleSummary.id,
      kind: "style",
      label: styleSummary.label,
      previewUrl: styleSummary.previewUrl,
      constraintText: styleSummary.constraintText,
    });
  }

  return anchors;
}

function alreadyCoveredByPrompt(normalizedPrompt: string, anchor: VisualAnchorItem): boolean {
  if (!normalizedPrompt) return false;
  const normalizedConstraint = normalizeForDedup(anchor.constraintText);
  if (!normalizedConstraint) return true;
  if (normalizedPrompt.includes(normalizedConstraint)) return true;

  const colonIndex = anchor.constraintText.indexOf("：");
  if (colonIndex !== -1) {
    const payload = normalizeForDedup(anchor.constraintText.slice(colonIndex + 1));
    const label = normalizeForDedup(anchor.label);
    if (payload.length >= 4 && normalizedPrompt.includes(payload) && (!label || normalizedPrompt.includes(label))) {
      return true;
    }
  }
  return false;
}

/**
 * 将已启用的视觉锚点约束去重后前置注入提示词（1 行紧凑锚点声明）。
 * 若用户提示词已包含相同约束或无启用锚点，原样返回不重复拼接。
 */
export function composeAnchoredPrompt(
  basePrompt: string | undefined,
  activeAnchors: readonly VisualAnchorItem[],
): string | undefined {
  const body = basePrompt?.trim() ?? "";
  if (!activeAnchors.length) return body || undefined;

  const normalizedBody = normalizeForDedup(body);
  const seenConstraints = new Set<string>();
  const clauses: string[] = [];

  for (const anchor of activeAnchors) {
    const text = anchor.constraintText.trim();
    if (!text) continue;
    const key = normalizeForDedup(text);
    if (!key || seenConstraints.has(key)) continue;
    if (alreadyCoveredByPrompt(normalizedBody, anchor)) continue;
    seenConstraints.add(key);
    clauses.push(text);
  }

  if (!clauses.length) return body || undefined;
  const header = `${ANCHOR_PREFIX}${clauses.join("；")}`;
  return body ? `${header}\n${body}` : header;
}
