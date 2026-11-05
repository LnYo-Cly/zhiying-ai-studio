"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";
import { useAgentSession } from "./use-agent-session";
import { useAgentPreview } from "./use-agent-preview";
import { useAgentMessageQueue } from "./use-agent-message-queue";
import type { AgentPanelPrefill } from "@/components/agent/agent-panel-types";

export function useAgentWorkspace({ initialPrompt, initialSessionId, seedWorkflow, workflow, worldbook, selectedNodeId, setWorkflow, setWorldbook, setBanner, scrollNodesIntoView, readString, setSelectedNodeId }: { initialPrompt: string; initialSessionId: string | null; seedWorkflow: WorkflowDocument; workflow: WorkflowDocument; worldbook: WorldbookDocument; selectedNodeId: WorkflowNodeId | null; setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>; setWorldbook: Dispatch<SetStateAction<WorldbookDocument>>; setBanner: (value: string) => void; scrollNodesIntoView: (workflow: WorkflowDocument, nodeIds: Iterable<WorkflowNodeId>) => void; readString: (value: unknown) => string | undefined; setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>> }) {
  const [currentModel, setCurrentModel] = useState("agnes-2.5-flash");
  const [agentPreview, setAgentPreview] = useState<AgentOperationPreview | null>(null);
  const [agentSnapshots, setAgentSnapshots] = useState<WorkspaceSnapshot[]>([]);
  const [agentFocusToken, setAgentFocusToken] = useState(0);
  const [agentPrefill, setAgentPrefill] = useState<AgentPanelPrefill | null>(null);
  const [highlightedNodeIds, setHighlightedNodeIds] = useState<Set<WorkflowNodeId>>(new Set());
  const [previewBusy, setPreviewBusy] = useState(false);
  const session = useAgentSession({ initialPrompt, initialSessionId, seedWorkflow, workflow, worldbook, selectedNodeId, currentModel, setCurrentModel, setAgentPreview, setBanner, previewBusy });
  const preview = useAgentPreview({ workflow, worldbook, agentPreview, setAgentPreview, selectedNodeId, setSelectedNodeId, studioSessionId: session.studioSessionId, permissionMode: session.permissionMode, setPermissionMode: session.setPermissionMode, agentSnapshots, setAgentSnapshots, setWorkflow, setWorldbook, setAgentMessages: session.setAgentMessages, setBanner, setHighlightedNodeIds, scrollNodesIntoView, readString: (value) => readString(value) ?? "", startRunStream: session.startRunStream, previewBusy, setPreviewBusy });
  const idle = !session.agentBusy && !session.liveRun && !session.pendingAskUser && !session.pendingAsync && !previewBusy && !agentPreview;
  const queue = useAgentMessageQueue({ idle, submit: session.handleAgentSubmit, sessionKey: session.studioSessionId });
  // 画布 Agent 坞的提交入口走队列；技能直用/重试仍直达 session（空闲时才可触发）。
  return { ...session, ...preview, handleAgentSubmit: queue.enqueueOrSubmit, queuedMessages: queue.queuedMessages, queuePaused: queue.queuePaused, removeQueuedMessage: queue.removeQueued, resumeQueue: queue.resumeQueue, agentPreview, setAgentPreview, agentSnapshots, setAgentSnapshots, agentFocusToken, setAgentFocusToken, agentPrefill, setAgentPrefill, highlightedNodeIds, currentModel };
}

export type AgentWorkspace = ReturnType<typeof useAgentWorkspace>;
