import {
  addWorkflowNode,
  getWorkflowNode,
  isWorkflowNodeKind,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
  type WorkflowPoint,
} from "@/lib/zhiying/workflow-model";
import { isRenderableNode } from "./canvas-utils";

/** content/config 里散布画布节点 id 引用（compositionRefNodeIds、styleRefNodeId、
 *  characterRefs、VideoReference.nodeId 等）。克隆组内部的引用必须指向新 id——
 *  递归走一遍克隆体，把命中 idMap 的字符串值换掉；指向组外原件的引用保留。 */
function remapNodeIdRefs(value: unknown, idMap: ReadonlyMap<string, WorkflowNodeId>): unknown {
  if (typeof value === "string") return idMap.get(value) ?? value;
  if (Array.isArray(value)) return value.map((item) => remapNodeIdRefs(item, idMap));
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.entries(record).map(([key, item]) => [key, remapNodeIdRefs(item, idMap)]));
  }
  return value;
}

/** I4 Alt 拖拽复制 + 多选工具栏「创建副本」共用的节点克隆通道。
 *  content/结构全拷（content 走 structuredClone，不与原件共享引用）、新 id、
 *  标题「副本」后缀、副本卡片尺寸对齐原件；原件不动。
 *  `positionOf` 由调用方给落点：菜单副本是 (+120,+48) 钳制偏移，
 *  Alt 拖拽是松手点（startBox + 拖拽 delta）。 */
export function duplicateWorkflowNodes(
  workflow: WorkflowDocument,
  nodeIds: WorkflowNodeId[],
  positionOf: (node: WorkflowNode) => WorkflowPoint,
  options?: { exactPosition?: boolean },
): { workflow: WorkflowDocument; createdIds: WorkflowNodeId[] } {
  let next = workflow;
  const createdIds: WorkflowNodeId[] = [];
  const idMap = new Map<string, WorkflowNodeId>();
  for (const nodeId of [...new Set(nodeIds)]) {
    const node = getWorkflowNode(next, nodeId);
    // 退役节点不可复制——副本等同新建 active 节点，白名单外 kind 直接跳过。
    if (!node || !isRenderableNode(node) || !isWorkflowNodeKind(node.kind)) continue;
    const requested = positionOf(node);
    const duplicated = addWorkflowNode(
      next,
      node.kind,
      requested,
      {
        title: `${node.title} 副本`,
        subtitle: node.subtitle,
        summary: node.summary,
        detail: node.detail,
        tags: [...node.tags],
        metrics: node.metrics.map((metric) => ({ ...metric })),
        preview: {
          kind: node.preview.kind,
          assets: node.preview.assets ? [...node.preview.assets] : undefined,
          text: node.preview.text,
          caption: node.preview.caption,
          scores: node.preview.scores ? node.preview.scores.map((score) => ({ ...score })) : undefined,
        },
        config: structuredClone(node.config),
        status: "default",
        content: node.content ? structuredClone(node.content) : node.content,
      },
    );
    if (!duplicated.nodeId) continue;
    idMap.set(nodeId, duplicated.nodeId);
    // keep duplicated card size matching source (media/text)
    // exactPosition：Alt 拖拽等用户显式落点优先——创建错位（I5）只管菜单/双击/Agent 的
    // 自动落点，不能把用户拖到的位置再搬走。
    next = {
      ...duplicated.workflow,
      nodes: duplicated.workflow.nodes.map((item) =>
        item.id === duplicated.nodeId
          ? { ...item, box: options?.exactPosition ? { x: requested.x, y: requested.y, width: node.box.width, height: node.box.height } : { ...item.box, width: node.box.width, height: node.box.height } }
          : item,
      ),
    };
    createdIds.push(duplicated.nodeId);
  }
  if (createdIds.length) {
    // 克隆组内互指的节点 id 引用重映射到新 id；指向组外原件的引用原样保留。
    const created = new Set(createdIds);
    next = {
      ...next,
      nodes: next.nodes.map((node) =>
        created.has(node.id)
          ? {
              ...node,
              content: node.content ? (remapNodeIdRefs(node.content, idMap) as WorkflowNode["content"]) : node.content,
              config: remapNodeIdRefs(node.config, idMap) as WorkflowNode["config"],
            }
          : node,
      ),
    };
  }
  return { workflow: next, createdIds };
}
