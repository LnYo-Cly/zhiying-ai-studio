import type { WorkflowDocument, WorkflowNode, WorkflowEdge } from "@/lib/zhiying/workflow-types";
import type { WorldbookDocument, WorldbookEntry } from "@/lib/zhiying/worldbook-model";

/**
 * 协作协议 op（P1）——与服务端 CollabOpApplier 同构的前端应用器，双端跑同一套
 * 收敛规则。寻址：prop-patch 的 pointer 是节点内相对路径，`id:` 段在数组里按元素
 * id 匹配（分镜卡 scenes[].shots[] 在并发增删下下标不稳定）；数字下标禁用、`-` 追加。
 */

export type CollabOp =
  | { op: "node-create"; node: WorkflowNode }
  | { op: "node-delete"; nodeId: string }
  | { op: "prop-patch"; nodeId: string; pointer: string; value: unknown }
  | { op: "edge-upsert"; edge: WorkflowEdge }
  | { op: "edge-delete"; edgeId: string }
  | { op: "group-upsert"; group: import("@/lib/zhiying/workflow-types").NodeGroup }
  | { op: "group-delete"; groupId: string }
  | { op: "worldbook-upsert"; entry: WorldbookEntry }
  | { op: "worldbook-delete"; entryId: string }
  | { op: "doc-patch"; field: "title" | "prompt"; value: string };

export type CollabDocumentPair = { workflow: WorkflowDocument; worldbook: WorldbookDocument };

/** 就地不可变更新（节点按 id 定位浅替换，其余结构共享）——返回新的顶层对象。 */
export function applyCollabOps(pair: CollabDocumentPair, ops: readonly CollabOp[]): CollabDocumentPair {
  let { workflow, worldbook } = pair;
  for (const op of ops) {
    switch (op.op) {
      case "node-create":
        if (!workflow.nodes.some((node) => node.id === op.node.id)) {
          workflow = { ...workflow, nodes: [...workflow.nodes, op.node] };
        }
        break;
      case "node-delete": {
        const exists = workflow.nodes.some((node) => node.id === op.nodeId);
        if (!exists) break;
        workflow = {
          ...workflow,
          nodes: workflow.nodes.filter((node) => node.id !== op.nodeId),
          edges: workflow.edges.filter(
            (edge) => edge.source.nodeId !== op.nodeId && edge.target.nodeId !== op.nodeId,
          ),
        };
        break;
      }
      case "prop-patch":
        workflow = patchNode(workflow, op.nodeId, (node) => setByPointer(node, op.pointer, op.value));
        break;
      case "edge-upsert":
        if (workflow.nodes.some((n) => n.id === op.edge.source.nodeId) && workflow.nodes.some((n) => n.id === op.edge.target.nodeId)) {
          const next = workflow.edges.filter((edge) => edge.id !== op.edge.id);
          workflow = { ...workflow, edges: [...next, op.edge] };
        }
        break;
      case "edge-delete":
        workflow = { ...workflow, edges: workflow.edges.filter((edge) => edge.id !== op.edgeId) };
        break;
      case "group-upsert": {
        const groups = workflow.groups ?? [];
        const next = groups.filter((group) => group.id !== op.group.id);
        workflow = { ...workflow, groups: [...next, op.group] };
        break;
      }
      case "group-delete": {
        const groups = workflow.groups ?? [];
        workflow = { ...workflow, groups: groups.filter((group) => group.id !== op.groupId) };
        break;
      }
      case "worldbook-upsert": {
        const entries = worldbook.entries.filter((entry) => entry.id !== op.entry.id);
        worldbook = { ...worldbook, entries: [...entries, op.entry] };
        break;
      }
      case "worldbook-delete":
        worldbook = { ...worldbook, entries: worldbook.entries.filter((entry) => entry.id !== op.entryId) };
        break;
      case "doc-patch":
        workflow = { ...workflow, [op.field]: op.value };
        break;
    }
  }
  return { workflow, worldbook };
}

function patchNode(workflow: WorkflowDocument, nodeId: string, mutate: (node: WorkflowNode) => WorkflowNode): WorkflowDocument {
  const index = workflow.nodes.findIndex((node) => node.id === nodeId);
  if (index < 0) return workflow;
  const nodes = [...workflow.nodes];
  nodes[index] = mutate(nodes[index]);
  return { ...workflow, nodes };
}

/** pointer 末段 set；`id:` 段按数组元素 id 匹配，`-` 仅末位追加。 */
function setByPointer(node: WorkflowNode, pointer: string, value: unknown): WorkflowNode {
  const segments = splitPointer(pointer);
  if (segments.length === 0) return node;
  const root: unknown = { ...node };
  const result = setSegment(root as Record<string, unknown>, segments, value);
  return result as WorkflowNode;
}

function setSegment(current: unknown, segments: string[], value: unknown): unknown {
  const [head, ...rest] = segments;
  if (rest.length === 0) {
    if (Array.isArray(current)) {
      if (head === "-") return [...current, value];
      return current; // 数字下标禁用
    }
    if (isRecord(current)) return { ...current, [head]: value };
    return current;
  }
  if (head.startsWith("id:")) {
    const id = head.slice("id:".length);
    if (Array.isArray(current)) {
      const index = current.findIndex((item) => isRecord(item) && item.id === id);
      if (index < 0) return current;
      const next = [...current];
      next[index] = setSegment(current[index], rest, value);
      return next;
    }
    return current;
  }
  if (Array.isArray(current)) return current;
  if (isRecord(current)) {
    const child = current[head];
    return { ...current, [head]: setSegment(child, rest, value) };
  }
  return current;
}

function splitPointer(pointer: string): string[] {
  if (!pointer.startsWith("/")) return [];
  return pointer.slice(1).split("/").map((raw) => raw.replace(/~1/g, "/").replace(/~0/g, "~"));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
