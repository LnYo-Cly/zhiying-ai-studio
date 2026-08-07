"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";
import { useAgentSession } from "./use-agent-session";
import { useAgentPreview } from "./use-agent-preview";

export function useAgentWorkspace({ initialPrompt, initialSessionId, seedWorkflow, workflow, worldbook, selectedNodeId, agentTargetTitle, setWorkflow, setWorldbook, setBanner, scrollNodesIntoView, readString, setSelectedNodeId }: { initialPrompt: string; initialSessionId: string | null; seedWorkflow: WorkflowDocument; workflow: WorkflowDocument; worldbook: WorldbookDocument; selectedNodeId: WorkflowNodeId | null; agentTargetTitle: string | null; setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>; setWorldbook: Dispatch<SetStateAction<WorldbookDocument>>; setBanner: (value: string) => void; scrollNodesIntoView: (workflow: WorkflowDocument, nodeIds: Iterable<WorkflowNodeId>) => void; readString: (value: unknown) => string | undefined; setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>> }) {
  const [currentModel, setCurrentModel] = useState("minimax-m3");
  const [agentPreview, setAgentPreview] = useState<AgentOperationPreview | null>(null);
  const [agentSnapshots, setAgentSnapshots] = useState<WorkspaceSnapshot[]>([]);
  const [agentFocusToken, setAgentFocusToken] = useState(0);
  const [highlightedNodeIds, setHighlightedNodeIds] = useState<Set<WorkflowNodeId>>(new Set());
  const session = useAgentSession({ initialPrompt, initialSessionId, seedWorkflow, workflow, selectedNodeId, agentTargetTitle, currentModel, setCurrentModel, setAgentPreview, setBanner });
  const preview = useAgentPreview({ workflow, worldbook, agentPreview, setAgentPreview, selectedNodeId, setSelectedNodeId, studioSessionId: session.studioSessionId, agentSnapshots, setAgentSnapshots, setWorkflow, setWorldbook, setAgentMessages: session.setAgentMessages, setBanner, setHighlightedNodeIds, scrollNodesIntoView, readString: (value) => readString(value) ?? "" });
  return { ...session, ...preview, agentPreview, setAgentPreview, agentSnapshots, setAgentSnapshots, agentFocusToken, setAgentFocusToken, highlightedNodeIds, currentModel };
}

export type AgentWorkspace = ReturnType<typeof useAgentWorkspace>;
