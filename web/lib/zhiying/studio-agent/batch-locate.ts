// 批看板与工具卡的「在画布定位」解析：批项 → 结果资产所属节点；工具输出 → 显式节点 ID。
// 纯函数，不知道面板与画布状态：命中就返回节点 id，没命中返回 null，调用方决定是否出按钮。

import type { WorkflowNode } from "@/lib/zhiying/workflow-model";

/** 单值字段优先于批量字段：工具明确说「就是这个节点」时不必看创建列表。 */
const NODE_ID_KEYS = ["nodeId", "targetNodeId"] as const;
const NODE_ID_LIST_KEYS = ["createdNodeIds", "updatedNodeIds", "nodeIds"] as const;

/** 只有 image/video/audio 三类结果节点带 assetIds。 */
function nodeAssetIds(node: WorkflowNode): readonly string[] {
  const content = node.content;
  if (!content) return [];
  if (content.kind !== "image" && content.kind !== "video" && content.kind !== "audio") return [];
  return content.assetIds ?? [];
}

/** 批项结果资产 → 画布节点：取第一个资产有交集的节点（结果节点通常只有一个）。 */
export function findNodeIdByAssetIds(
  nodes: ReadonlyArray<WorkflowNode>,
  assetIds: ReadonlyArray<string>,
): string | null {
  if (!assetIds.length) return null;
  const wanted = new Set(assetIds);
  for (const node of nodes) {
    if (nodeAssetIds(node).some((assetId) => wanted.has(assetId))) return node.id;
  }
  return null;
}

function accepted(value: unknown, existingNodeIds?: ReadonlySet<string>): string | null {
  if (typeof value !== "string") return null;
  const nodeId = value.trim();
  if (!nodeId) return null;
  return !existingNodeIds || existingNodeIds.has(nodeId) ? nodeId : null;
}

/**
 * 工具输出 → 可定位节点 id。传了 existingNodeIds 就只接受当前画布上还存在的节点
 * （创建后被删掉的节点点了也没有落点）。字段形状不对就当没写，不去猜。
 */
export function extractLocatableNodeId(
  toolResult: Record<string, unknown> | null | undefined,
  existingNodeIds?: ReadonlySet<string>,
): string | null {
  if (!toolResult) return null;
  for (const key of NODE_ID_KEYS) {
    const nodeId = accepted(toolResult[key], existingNodeIds);
    if (nodeId) return nodeId;
  }
  for (const key of NODE_ID_LIST_KEYS) {
    const raw = toolResult[key];
    if (!Array.isArray(raw)) continue;
    for (const value of raw) {
      const nodeId = accepted(value, existingNodeIds);
      if (nodeId) return nodeId;
    }
  }
  return null;
}
