import { WORKFLOW_SCHEMA_VERSION, WORKFLOW_STORAGE_KEY, type WorkflowDocument, type WorkflowNode } from "./workflow-types";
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
    if (!Array.isArray(value.nodes) || !value.nodes.every(isWorkflowNode) || !Array.isArray(value.edges) || !value.edges.every(isWorkflowEdge)) return null;
    const workflow = value as unknown as WorkflowDocument;
    return {
      ...workflow,
      // Backfill the high-water mark for documents written before the counter
      // existed, so deleting the largest text node still cannot reuse it.
      textNodeSequence: getTextNodeHighWaterMark(workflow),
      nodes: (value.nodes as WorkflowNode[]).map((node) =>
        node.directorRoute
          ? { ...node, directorRoute: normalizeDirectorRoute(node.directorRoute)! }
          : node
      ),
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
