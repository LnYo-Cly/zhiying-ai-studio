import type { WorkflowEdgeId, WorkflowNodeId } from "./workflow-types";

export function createWorkflowId(prefix: "workflow" | "node" | "edge") {
  const stamp = Date.now().toString(36);
  const entropy = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${stamp}_${entropy}`;
}

export function createStableWorkflowId(prefix: "workflow", ...parts: string[]): string;
export function createStableWorkflowId(prefix: "node", ...parts: string[]): WorkflowNodeId;
export function createStableWorkflowId(prefix: "edge", ...parts: string[]): WorkflowEdgeId;
export function createStableWorkflowId(prefix: "workflow" | "node" | "edge", ...parts: string[]) {
  const seed = parts.join("|");
  const hash = createStableHash(`${prefix}|${seed}`);
  return `${prefix}_${hash}`;
}

function createStableHash(value: string) {
  let hash = 0x811c9dc5;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(36);
}

