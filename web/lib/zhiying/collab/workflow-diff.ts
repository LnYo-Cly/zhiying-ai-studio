import type { WorkflowDocument, WorkflowNode } from "@/lib/zhiying/workflow-types";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import type { CollabOp } from "./collab-ops";

/**
 * diff 桥（P1-3 批 2）：把一次函数式 workflow/worldbook 更新结构 diff 成协作 ops。
 * 粒度：节点字段级（浅 key，深比较等值跳过）——「A 拖 box + B 改 content」互不覆盖；
 * content 整块替换（分镜卡 shot 级 id: 寻址留给 script-panel 专项）。
 * updatedAt 等元数据跳过（每次更新都变，广播无意义）。
 */

const SKIPPED_NODE_KEYS = new Set(["updatedAt"]);

export function diffWorkflowToOps(before: WorkflowDocument, after: WorkflowDocument): CollabOp[] {
  const ops: CollabOp[] = [];
  if (before.title !== after.title) ops.push({ op: "doc-patch", field: "title", value: after.title });
  if (before.prompt !== after.prompt) ops.push({ op: "doc-patch", field: "prompt", value: after.prompt });

  const beforeNodes = new Map(before.nodes.map((node) => [node.id, node]));
  const afterNodes = new Map(after.nodes.map((node) => [node.id, node]));
  for (const node of after.nodes) {
    const old = beforeNodes.get(node.id);
    if (!old) {
      ops.push({ op: "node-create", node });
      continue;
    }
    diffNodeKeys(old, node, ops);
  }
  for (const node of before.nodes) {
    if (!afterNodes.has(node.id)) ops.push({ op: "node-delete", nodeId: node.id });
  }

  const beforeEdges = new Map(before.edges.map((edge) => [edge.id, edge]));
  for (const edge of after.edges) {
    const old = beforeEdges.get(edge.id);
    if (!old || !jsonEqual(old, edge)) ops.push({ op: "edge-upsert", edge });
  }
  for (const edge of before.edges) {
    if (!after.edges.some((item) => item.id === edge.id)) ops.push({ op: "edge-delete", edgeId: edge.id });
  }

  const beforeGroups = before.groups ?? [];
  const afterGroups = after.groups ?? [];
  for (const group of afterGroups) {
    const old = beforeGroups.find((item) => item.id === group.id);
    if (!old || !jsonEqual(old, group)) ops.push({ op: "group-upsert", group });
  }
  for (const group of beforeGroups) {
    if (!afterGroups.some((item) => item.id === group.id)) {
      ops.push({ op: "group-delete", groupId: group.id });
    }
  }
  return ops;
}

export function diffWorldbookToOps(before: WorldbookDocument, after: WorldbookDocument): CollabOp[] {
  const beforeEntries = new Map(before.entries.map((entry) => [entry.id, entry]));
  const ops: CollabOp[] = [];
  for (const entry of after.entries) {
    const old = beforeEntries.get(entry.id);
    if (!old || !jsonEqual(old, entry)) ops.push({ op: "worldbook-upsert", entry });
  }
  for (const entry of before.entries) {
    if (!after.entries.some((item) => item.id === entry.id)) ops.push({ op: "worldbook-delete", entryId: entry.id });
  }
  return ops;
}

function diffNodeKeys(old: WorkflowNode, node: WorkflowNode, ops: CollabOp[]): void {
  for (const key of Object.keys(node) as (keyof WorkflowNode)[]) {
    if (SKIPPED_NODE_KEYS.has(key as string)) continue;
    if (!jsonEqual(old[key], node[key])) {
      ops.push({ op: "prop-patch", nodeId: node.id, pointer: `/${key as string}`, value: node[key] });
    }
  }
  for (const key of Object.keys(old) as (keyof WorkflowNode)[]) {
    if (SKIPPED_NODE_KEYS.has(key as string)) continue;
    if (!(key in node)) {
      ops.push({ op: "prop-patch", nodeId: node.id, pointer: `/${key as string}`, value: null });
    }
  }
}

/** 值是 JSON 安全的文档片段：序列化对比即深比较（引用相等快速路径在前）。 */
function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}
