import { WORKFLOW_SCHEMA_VERSION, WORKFLOW_STORAGE_KEY, isRetiredNodeKind, isWorkflowNodeKind, type WorkflowDocument, type WorkflowEdge, type WorkflowNode } from "./workflow-types";
import { getTextNodeHighWaterMark } from "./workflow-graph";
import { migrateWorkflowCanvasLayout } from "./workflow-layout";
import { isRecord, isWorkflowEdge, isWorkflowNode, normalizeDirectorRoute } from "./workflow-director";
import { sanitizeWorkflowMediaForPersist } from "./canvas-media-persist";
import { storageScope } from "./local-storage-scope";

export function serializeWorkflow(workflow: WorkflowDocument) {
  return JSON.stringify(sanitizeWorkflowMediaForPersist(workflow), (key, value) => key === "availableInSession" ? false : value, 2);
}

export type WorkflowStorage = Pick<Storage, "getItem" | "setItem">;

function getWorkflowStorageKey(projectId: string) {
  return `${WORKFLOW_STORAGE_KEY}:${storageScope()}:${projectId}`;
}

export function parseWorkflow(rawValue: string | null): WorkflowDocument | null {
  if (!rawValue) return null;

  try {
    const value: unknown = JSON.parse(rawValue);
    if (!isRecord(value) || value.schemaVersion !== WORKFLOW_SCHEMA_VERSION) return null;
    if (typeof value.projectId !== "string" || typeof value.title !== "string" || typeof value.prompt !== "string" || typeof value.updatedAt !== "string") return null;
    if (value.textNodeSequence !== undefined && (typeof value.textNodeSequence !== "number" || !Number.isInteger(value.textNodeSequence) || value.textNodeSequence < 0)) return null;
    if (!Array.isArray(value.nodes) || !Array.isArray(value.edges) || !value.edges.every(isWorkflowEdge)) return null;
    // 未知 kind（旧文档里的 start/end/config/comfyui 等）：滤掉该节点，连同指向它
    // 的连线一起丢弃；白名单外的退役 kind（shot/frame-analysis，dec_06BF…）保留，
    // 渲染层给「已停用」兜底卡。kind 合法但结构残缺的节点仍走 isWorkflowNode
    // 整体验证，失败即 null。
    const candidates = value.nodes.filter((node) => isRecord(node) && (isWorkflowNodeKind(node.kind) || isRetiredNodeKind(node.kind)));
    if (!candidates.every(isWorkflowNode)) return null;
    const nodes = candidates as unknown as WorkflowNode[];
    const keptIds = new Set(nodes.map((node) => node.id));
    const workflow = value as unknown as WorkflowDocument;
    return {
      ...workflow,
      // Backfill the high-water mark for documents written before the counter
      // existed, so deleting the largest text node still cannot reuse it.
      textNodeSequence: getTextNodeHighWaterMark({ ...workflow, nodes }),
      nodes: nodes.map((node) =>
        node.directorRoute
          ? { ...node, directorRoute: normalizeDirectorRoute(node.directorRoute)! }
          : node
      ),
      edges: (value.edges as WorkflowEdge[]).filter((edge) => keptIds.has(edge.source.nodeId) && keptIds.has(edge.target.nodeId)),
    };
  } catch {
    return null;
  }
}

export function loadWorkflow(storage: WorkflowStorage, projectId: string) {
  const workflow = parseWorkflow(storage.getItem(getWorkflowStorageKey(projectId)));
  if (workflow?.projectId === projectId) return migrateWorkflowCanvasLayout(workflow);

  // 裸 legacy key 是账号隔离之前的旧数据：仅匿名作用域回读，避免读到他人的画布副本。
  if (storageScope() !== "u:anon") return null;
  const legacyWorkflow = parseWorkflow(storage.getItem(WORKFLOW_STORAGE_KEY));
  return legacyWorkflow?.projectId === projectId ? migrateWorkflowCanvasLayout(legacyWorkflow) : null;
}

export function saveWorkflow(storage: WorkflowStorage, workflow: WorkflowDocument, now = new Date()) {
  storage.setItem(getWorkflowStorageKey(workflow.projectId), serializeWorkflow({ ...workflow, updatedAt: now.toISOString() }));
}
