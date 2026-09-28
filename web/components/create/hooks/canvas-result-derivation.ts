import type { Dispatch, SetStateAction } from "react";
import {
  addWorkflowNode,
  connectWorkflowNodes,
  getImageContentAssets,
  getTextContentPlainText,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { appendNodeGroup } from "@/lib/zhiying/group-ops";
import { createPileGroup } from "@/lib/zhiying/pile-ops";
import { getIncomingComposerReferences } from "@/components/canvas/composer-reference-utils";
import { getSpawnPosition } from "../canvas/canvas-utils";
import { getCanvasAppearance } from "./use-canvas-appearance";

/** 派生语义（D2）：只有这些 kind 承接生成结果，可派生同类型结果节点。 */
export const DERIVABLE_KINDS = new Set(["image", "video", "audio", "text"]);

/** 节点是否已有"完稿内容"——有新内容时才需要派生，空节点/纯加载态写回自身。 */
export function hasCompletedContent(node: WorkflowNode): boolean {
  const content = node.content;
  if (!content) return false;
  if (content.kind === "image") {
    return getImageContentAssets(content.urls).some((asset) => asset.status === "success")
      || Boolean(content.url || content.base64 || content.assetIds?.length);
  }
  if (content.kind === "video") return Boolean(content.videoUrl || content.assetIds?.length);
  if (content.kind === "audio") return Boolean(content.audioUrl || content.base64 || content.assetIds?.length);
  if (content.kind === "text") return Boolean(getTextContentPlainText(content).trim());
  return false;
}

/**
 * G2 批量结果排布 ③：pile = 同源派生结果收进带 kind:"pile" 标记的折叠组
 * （TapNow Stack 语义——成员仍是真实节点，堆叠卡点开画廊逐张看/整堆送 Agent）；
 * 成员上限 PILE_MAX_MEMBERS，超出结果留在堆外正常可见。
 * spread 或只有单个派生结果时不动（单结果先铺开，第二个起才收堆叠）。
 */
export function applyResultLayout(workflow: WorkflowDocument, source: WorkflowNode): WorkflowDocument {
  if (getCanvasAppearance().resultLayout !== "pile") return workflow;
  const derivedIds = workflow.nodes
    .filter((node) => node.config?.derivedFrom === source.id)
    .map((node) => node.id);
  if (derivedIds.length < 2) return workflow;
  const pile = workflow.groups?.find((group) => group.nodeIds.some((id) => derivedIds.includes(id)));
  return appendNodeGroup(workflow, createPileGroup({
    id: pile?.id ?? `pile_${source.id}`,
    title: pile?.title ?? `${source.title} · 生成堆叠`,
    nodeIds: derivedIds,
  }));
}

/**
 * 有内容节点收到新 submission → 右侧派生同类型结果节点 + result 边（原件永不覆盖）。
 * P-A 生成语义：新节点继承源节点输入边（reference/continuity/compose；result 血缘
 * 边只留 source→derived 一条），config.generateOnce 标记单次生成。
 * 记账（D3）：config.derivedFrom 源节点 + referenceNodeIds 上游引用列表；
 * 同时清掉源节点的编辑意图（config.sourceAssetIds）——派生已发生，意图不再驻留。
 * 返回新节点 id；不适用返回 null。
 */
export function spawnGenerationResultNode(
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>,
  workflow: WorkflowDocument,
  source: WorkflowNode,
): WorkflowNodeId | null {
  const kind = source.kind as "image" | "video" | "audio" | "text";
  const references = getIncomingComposerReferences(source, workflow.edges, new Map(workflow.nodes.map((item) => [item.id, item])));
  // pile 模式下新结果贴着上一份派生结果层叠（折叠组框取成员并集，保持紧凑）。
  const pileMode = getCanvasAppearance().resultLayout === "pile";
  const lastDerived = pileMode ? workflow.nodes.filter((node) => node.config?.derivedFrom === source.id).at(-1) : undefined;
  const position = lastDerived ? { x: lastDerived.box.x + 28, y: lastDerived.box.y + 28 } : getSpawnPosition(kind, source, workflow);
  const inserted = addWorkflowNode(workflow, kind, position, {
    title: `${source.title} · 生成`,
    status: "generating",
    config: {
      derivedFrom: source.id,
      generateOnce: true,
      referenceNodeIds: references.map((reference) => reference.sourceNodeId),
    },
  });
  if (!inserted.nodeId) return null;
  // 输入边继承：复制源节点的非 result 入边到新节点，再接 source→derived 血缘边。
  let nextWorkflow = inserted.workflow;
  for (const edge of workflow.edges) {
    if (edge.target.nodeId === source.id && edge.kind !== "result") {
      nextWorkflow = connectWorkflowNodes(nextWorkflow, edge.source.nodeId, inserted.nodeId, edge.kind).workflow;
    }
  }
  const wired = connectWorkflowNodes(nextWorkflow, source.id, inserted.nodeId, "result");
  nextWorkflow = wired.edgeId ? wired.workflow : nextWorkflow;
  nextWorkflow = applyResultLayout(nextWorkflow, source);
  setWorkflow({
    ...nextWorkflow,
    nodes: nextWorkflow.nodes.map((item) => item.id === source.id
      ? { ...item, config: Object.fromEntries(Object.entries(item.config ?? {}).filter(([key]) => key !== "sourceAssetIds")) }
      : item),
  });
  return inserted.nodeId;
}
