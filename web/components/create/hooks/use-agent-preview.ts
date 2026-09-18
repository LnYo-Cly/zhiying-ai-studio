"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import { describeGenerationTask } from "../canvas/director-desk-utils";
import { buildWorkspaceOpsFromAgent } from "../canvas/agent-workspace-ops";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import { applyWorkspaceOps, cloneWorkspaceSnapshot, type WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";

type Args = {
  workflow: WorkflowDocument;
  worldbook: WorldbookDocument;
  agentPreview: AgentOperationPreview | null;
  setAgentPreview: Dispatch<SetStateAction<AgentOperationPreview | null>>;
  selectedNodeId: WorkflowNodeId | null;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  studioSessionId: string | null;
  agentSnapshots: WorkspaceSnapshot[];
  setAgentSnapshots: Dispatch<SetStateAction<WorkspaceSnapshot[]>>;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setWorldbook: Dispatch<SetStateAction<WorldbookDocument>>;
  setAgentMessages: Dispatch<SetStateAction<AgentMessage[]>>;
  setBanner: (value: string) => void;
  setHighlightedNodeIds: Dispatch<SetStateAction<Set<WorkflowNodeId>>>;
  scrollNodesIntoView: (workflow: WorkflowDocument, nodeIds: Iterable<WorkflowNodeId>) => void;
  readString: (value: unknown) => string;
};

export function useAgentPreview({
  workflow,
  worldbook,
  agentPreview,
  setAgentPreview,
  selectedNodeId,
  setSelectedNodeId,
  studioSessionId,
  agentSnapshots,
  setAgentSnapshots,
  setWorkflow,
  setWorldbook,
  setAgentMessages,
  setBanner,
  setHighlightedNodeIds,
  scrollNodesIntoView,
  readString,
}: Args) {
  const [previewBusy, setPreviewBusy] = useState(false);
  // 「本会话批准」：会话级自动应用开关，绑定 studioSessionId，切会话即失效（防越权批准）。
  const [opsAutoApprove, setOpsAutoApprove] = useState(false);
  useEffect(() => { setOpsAutoApprove(false); }, [studioSessionId]);

  async function confirmGenerationIntents(previewIds: string[]) {
    if (!studioSessionId) return;
    const results: string[] = [];
    for (const previewId of previewIds) {
      try {
        results.push(describeGenerationTask(await studioAgentApi.confirmGenerationIntent(studioSessionId, previewId)));
      } catch (error) {
        results.push(`失败（${error instanceof Error ? error.message : "未知错误"}）`);
      }
    }
    setAgentMessages((current) => [...current, {
      id: `agent_message_${Date.now()}_gen`,
      role: "assistant",
      text: `[生成任务 x${results.length}] ${results.join("；")}`,
    }]);
    setBanner(`已提交 ${results.length} 个生成任务。`);
  }

  async function applyAgentPreview() {
    if (!agentPreview || previewBusy) return;
    // 审批卡即确认面（confirmRequired 在卡上已标「需确认」），不再叠 window.confirm。
    setPreviewBusy(true);
    try {
      const generationPreviewIds = agentPreview.operations
        .map((operation) => readString(operation.payload?.generationPreviewId))
        .filter(Boolean);
      const before = cloneWorkspaceSnapshot({ workflow, worldbook });
      const planned = buildWorkspaceOpsFromAgent(agentPreview.operations, before, selectedNodeId, readString);

      if (!planned.ops.length) {
        setAgentPreview(null);
        if (generationPreviewIds.length) await confirmGenerationIntents(generationPreviewIds);
        else setBanner("没有可应用到画布的操作。");
        return;
      }

      setAgentSnapshots((current) => [...current, before].slice(-8));
      const next = applyWorkspaceOps(before, planned.ops);
      const beforeIds = new Set(before.workflow.nodes.map((node) => node.id));
      const addedNodeIds = next.workflow.nodes.map((node) => node.id).filter((id) => !beforeIds.has(id));
      const affectedNodeIds = new Set<WorkflowNodeId>([
        ...addedNodeIds,
        ...[...planned.touchedNodeIds].filter((id) => next.workflow.nodes.some((node) => node.id === id)),
      ]);
      const setTarget = planned.selection?.kind === "set" ? planned.selection.nodeId : undefined;
      const nextSelected = planned.selection?.kind === "added"
        ? addedNodeIds[planned.selection.index] ?? null
        : setTarget !== undefined
          ? (next.workflow.nodes.some((node) => node.id === setTarget) ? setTarget : null)
          : planned.selection?.kind === "clear" ? null : undefined;

      setWorkflow(next.workflow);
      setWorldbook(next.worldbook);
      if (nextSelected !== undefined) setSelectedNodeId(nextSelected);
      setHighlightedNodeIds(affectedNodeIds);
      window.setTimeout(() => setHighlightedNodeIds(new Set()), 1600);
      scrollNodesIntoView(next.workflow, affectedNodeIds);
      setAgentPreview(null);
      setAgentMessages((current) => [...current, {
        id: `agent_message_${Date.now()}_applied`,
        role: "assistant",
        text: "已应用到画布，并生成了一个可撤销快照。",
      }]);
      setBanner("Agent 操作已应用。");
      if (generationPreviewIds.length) await confirmGenerationIntents(generationPreviewIds);
    } finally {
      setPreviewBusy(false);
    }
  }

  // 自动应用：会话开关打开时新预览不弹卡直接进 ops 管线；失败则退回手动卡（关开关防重试风暴）。
  useEffect(() => {
    if (!agentPreview || !opsAutoApprove || previewBusy) return;
    applyAgentPreview().catch((error: unknown) => {
      setOpsAutoApprove(false);
      setBanner(`自动应用失败（${error instanceof Error ? error.message : "未知错误"}），请手动确认。`);
    });
  }, [agentPreview, opsAutoApprove, previewBusy]);

  function approveOpsForSession() {
    setOpsAutoApprove(true);
    void applyAgentPreview();
  }

  function undoAgentOperation() {
    const previous = agentSnapshots.at(-1);
    if (!previous) return;
    const restored = applyWorkspaceOps(
      { workflow, worldbook },
      [{ kind: "replace-workspace", workflow: previous.workflow, worldbook: previous.worldbook }],
    );
    setWorkflow(restored.workflow);
    setWorldbook(restored.worldbook);
    setAgentSnapshots((current) => current.slice(0, -1));
    setAgentMessages((current) => [...current, {
      id: `agent_message_${Date.now()}_undo`,
      role: "assistant",
      text: "已撤销上一组 Agent 操作。",
    }]);
    setBanner("已撤销 Agent 操作。");
  }

  return { previewBusy, applyAgentPreview, undoAgentOperation, opsAutoApprove, approveOpsForSession, disableOpsAutoApprove: () => setOpsAutoApprove(false) };
}
