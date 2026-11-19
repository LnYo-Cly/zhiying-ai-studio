"use client";

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import { buildWorkspaceOpsFromAgent } from "../canvas/agent-workspace-ops";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AgentPermissionMode, BatchApprovalDecisionBody } from "@/lib/zhiying/studio-agent/types";
import { applyWorkspaceOps, cloneWorkspaceSnapshot, type WorkspaceSnapshot } from "@/lib/zhiying/workspace-ops";
import { appendAgentSnapshot } from "@/lib/zhiying/agent-snapshot-store";
import { rehydrateWorkflowMedia } from "@/lib/zhiying/canvas-media-persist";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import { workspaceSnapshotPayload } from "./agent-session-history";
import { useCollabRole } from "./use-collab-role";
import { agentApprovalRestricted } from "@/lib/zhiying/project-members-api";
import { readGenerationAutoAllow } from "@/components/canvas/generation-confirm-prefs";
import { carryMarkBelow, isUntouchedSince, type AgentUndoMark } from "@/lib/zhiying/agent-undo-guard";

type Args = {
  workflow: WorkflowDocument;
  worldbook: WorldbookDocument;
  agentPreview: AgentOperationPreview | null;
  setAgentPreview: Dispatch<SetStateAction<AgentOperationPreview | null>>;
  selectedNodeId: WorkflowNodeId | null;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  studioSessionId: string | null;
  /** 会话级权限模式（唯一真源在 useAgentSession；此处只读它决定自动应用）。 */
  permissionMode: AgentPermissionMode;
  setPermissionMode: Dispatch<SetStateAction<AgentPermissionMode>>;
  agentSnapshots: WorkspaceSnapshot[];
  setAgentSnapshots: Dispatch<SetStateAction<WorkspaceSnapshot[]>>;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setWorldbook: Dispatch<SetStateAction<WorldbookDocument>>;
  setAgentMessages: Dispatch<SetStateAction<AgentMessage[]>>;
  setBanner: (value: string) => void;
  setHighlightedNodeIds: Dispatch<SetStateAction<Set<WorkflowNodeId>>>;
  scrollNodesIntoView: (workflow: WorkflowDocument, nodeIds: Iterable<WorkflowNodeId>) => void;
  readString: (value: unknown) => string;
  /** 审批投递成功后订阅续跑 run 的 SSE（resume_approval 续同一 execution）。 */
  startRunStream: (runId: string, streamUrl: string) => void;
  previewBusy: boolean;
  setPreviewBusy: Dispatch<SetStateAction<boolean>>;
};

export function useAgentPreview({
  workflow,
  worldbook,
  agentPreview,
  setAgentPreview,
  selectedNodeId,
  setSelectedNodeId,
  studioSessionId,
  permissionMode,
  setPermissionMode,
  agentSnapshots,
  setAgentSnapshots,
  setWorkflow,
  setWorldbook,
  setAgentMessages,
  setBanner,
  setHighlightedNodeIds,
  scrollNodesIntoView,
  readString,
  startRunStream,
  previewBusy,
  setPreviewBusy,
}: Args) {
  // 撤销快照 → 应用记录；只在本次挂载内有效（刷新后读回的快照无记录，撤销改走消息「恢复」）。
  const undoMarksRef = useRef(new WeakMap<WorkspaceSnapshot, AgentUndoMark>());
  // C3：项目策略限制 editor 批准 Agent 操作（owner 恒可；角色未知交给后端 403 兜底）。
  const collab = useCollabRole(workflow.projectId);
  const approvalRestricted = agentApprovalRestricted(collab.role, collab.policy);
  // 最新画布：投递 await 期间闭包里的 workflow/worldbook 已过期，回滚判断读这里。
  const liveRef = useRef<WorkspaceSnapshot>({ workflow, worldbook });
  useEffect(() => { liveRef.current = { workflow, worldbook }; }, [workflow, worldbook]);
  // 权限模式是会话级状态（useAgentSession 持有并随会话持久化），这里只消费它：
  // 仅 auto 时画布操作自动应用；生成请求另看持久化「不再询问」（zhiying.generation.autoAllow）。

  /**
   * 已应用画布的回滚：投递失败时把画布还原到审批前快照，卡片保留供重试。
   * 仅当画布仍是本次应用的结果才还原；await 期间用户已改动则保留画布，返回 false。
   */
  function restoreBefore(before: WorkspaceSnapshot): boolean {
    if (!isUntouchedSince(undoMarksRef.current.get(before), liveRef.current)) return false;
    setWorkflow(before.workflow);
    setWorldbook(before.worldbook);
    setAgentSnapshots((current) => current.slice(0, -1));
    setHighlightedNodeIds(new Set());
    return true;
  }

  /** 批准：先按卡上 ops 落画布，再把「决策 + 应用后快照」投递进 durable wait 续跑。 */
  async function applyAgentPreview() {
    if (!agentPreview || previewBusy) return;
    if (approvalRestricted) {
      setBanner("当前项目限制了协作者批准 Agent 操作，请联系项目所有者调整成员策略。");
      return;
    }
    if (!studioSessionId || !agentPreview.waitId) {
      setAgentPreview(null);
      setBanner("该提议已失效，请让 Agent 重新发起。");
      return;
    }
    // 审批卡即确认面（confirmRequired 在卡上已标「需确认」），不再叠 window.confirm。
    setPreviewBusy(true);
    const isGeneration = agentPreview.toolName === "request_generation";
    const before = cloneWorkspaceSnapshot({ workflow, worldbook });
    let applied = false;
    try {
      const planned = buildWorkspaceOpsFromAgent(agentPreview.operations, before, selectedNodeId, readString);
      let postApplySnapshot: Record<string, unknown> | undefined;
      let messageSnapshot: AgentMessage["snapshot"];
      if (planned.ops.length) {
        applied = true;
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

        undoMarksRef.current.set(before, { applied: next, base: { workflow, worldbook } });
        setWorkflow(next.workflow);
        setWorldbook(next.worldbook);
        liveRef.current = next;
        if (nextSelected !== undefined) setSelectedNodeId(nextSelected);
        setHighlightedNodeIds(affectedNodeIds);
        window.setTimeout(() => setHighlightedNodeIds(new Set()), 1600);
        scrollNodesIntoView(next.workflow, affectedNodeIds);
        // 续跑 turn 看到的画布应是应用后的状态。
        postApplySnapshot = workspaceSnapshotPayload(
          next.workflow, nextSelected === undefined ? selectedNodeId : nextSelected, next.worldbook);
        // W2c 消息级快照：callId 是刷新后按 tool part 回挂的锚点，waitId 兜底。
        const snapshotCallId = agentPreview.callId ?? agentPreview.waitId;
        messageSnapshot = { callId: snapshotCallId, before, after: cloneWorkspaceSnapshot({ workflow: next.workflow, worldbook: next.worldbook }) };
        if (snapshotCallId) {
          appendAgentSnapshot(window.localStorage, studioSessionId, {
            callId: snapshotCallId,
            createdAt: new Date().toISOString(),
            before,
            after: cloneWorkspaceSnapshot({ workflow: next.workflow, worldbook: next.worldbook }),
          });
        }
      }

      // 消解回执：失败与 pending→命中的记录落成可读文本——本端进消息警示，
      // note 随决议投递让续跑的 Agent 读到真实消解结果（W2b 可追溯/不静默吞）。
      const resolutionNotes = planned.resolutions
        .filter((item) => item.outcome !== "applied")
        .map((item) => item.note);
      const skippedNotes = planned.resolutions.filter((item) => item.outcome === "skipped").map((item) => item.note);
      const result = await studioAgentApi.deliverApproval(studioSessionId, agentPreview.waitId, {
        decision: "approve",
        ...(resolutionNotes.length ? { note: resolutionNotes.join("；") } : {}),
        workspaceSnapshot: postApplySnapshot,
        // 宿主应用回执：跳过数/被跳过的 op kind 随决议落库，admin trace/决议页可查。
        ...(isGeneration ? {} : {
          opsApplied: planned.ops.length,
          opsSkipped: planned.skipped,
          skippedKinds: planned.skippedKinds,
        }),
      });
      setAgentPreview(null);
      const skippedNote = skippedNotes.length ? `${skippedNotes.length} 项操作被跳过：${skippedNotes.join("；")}` : "";
      setAgentMessages((current) => [...current, {
        id: `agent_message_${Date.now()}_approved`,
        role: "assistant",
        text: isGeneration
          ? `已批准，生成任务已创建${result.taskId ? `（${result.taskId}）` : ""}。`
          : planned.ops.length
            ? "已批准并应用到画布，生成了可撤销快照。"
            : "已批准。",
        ...(skippedNote ? { warning: skippedNote } : {}),
        ...(messageSnapshot ? { snapshot: messageSnapshot } : {}),
      }]);
      setBanner(isGeneration ? "生成任务已创建，Agent 继续执行。" : skippedNote ? `Agent 操作已批准并应用；${skippedNote}。` : "Agent 操作已批准并应用。");
      startRunStream(result.run.id, result.streamUrl);
    } catch (error) {
      // 投递失败：wait 未决议，把乐观应用的画布改动还原，卡片保留可重试。
      const kept = applied && !restoreBefore(before);
      setBanner("批准投递失败：" + (error instanceof Error ? error.message : "请重试")
        + (kept ? "；画布在等待期间已有改动，已保留当前画布（含 Agent 改动），重试前请确认不会重复应用。" : ""));
    } finally {
      setPreviewBusy(false);
    }
  }

  /**
   * Y7-PR3 批量审批：卡片已按服务端 quote 组好决议体（只含 index/selected/modelId/spec + quoteId），
   * 这里只负责投递、清卡、续跑同一条 execution；失败保留卡片并抛出给卡片呈现。
   */
  async function submitBatchApproval(body: BatchApprovalDecisionBody) {
    if (previewBusy) return;
    if (approvalRestricted) {
      throw new Error("当前项目限制了协作者批准 Agent 操作，请联系项目所有者调整成员策略。");
    }
    if (!agentPreview || !studioSessionId || !agentPreview.waitId) {
      setAgentPreview(null);
      throw new Error("该提议已失效，请让 Agent 重新发起。");
    }
    setPreviewBusy(true);
    try {
      const result = await studioAgentApi.deliverApproval(studioSessionId, agentPreview.waitId, body);
      setAgentPreview(null);
      const approvedCount = body.decision === "approve" ? body.items?.filter((item) => item.selected).length ?? 0 : 0;
      const submittedBatch = body.decision === "approve" && Boolean(result.batchId);
      setAgentMessages((current) => [...current, {
        id: `agent_message_${Date.now()}_batch`,
        role: "assistant",
        text: submittedBatch
          ? `已提交 ${approvedCount} 项生成，制作看板可查看进度。`
          : body.decision === "reject" ? "已拒绝本批生成，Agent 继续执行。" : "已批准。",
      }]);
      setBanner(submittedBatch ? "生成批已提交，制作看板可查看进度。" : body.decision === "reject" ? "已拒绝生成批。" : "已批准。");
      startRunStream(result.run.id, result.streamUrl);
    } catch (error) {
      setBanner("批准投递失败：" + (error instanceof Error ? error.message : "请重试"));
      throw error;
    } finally {
      setPreviewBusy(false);
    }
  }

  /** 拒绝：不碰画布，只把决策投递进 wait；备注随决议回传，Agent 续跑后会读到「已拒绝 + 原因」。 */
  async function rejectAgentPreview(note?: string) {
    if (!agentPreview || previewBusy) return;
    if (!studioSessionId || !agentPreview.waitId) {
      setAgentPreview(null);
      setBanner("该提议已失效。");
      return;
    }
    setPreviewBusy(true);
    try {
      const trimmed = note?.trim() || undefined;
      const result = await studioAgentApi.deliverApproval(studioSessionId, agentPreview.waitId, {
        decision: "reject",
        ...(trimmed ? { note: trimmed } : {}),
      });
      setAgentPreview(null);
      setBanner(trimmed ? "已拒绝 Agent 提议（含原因）。" : "已拒绝 Agent 提议。");
      startRunStream(result.run.id, result.streamUrl);
    } catch (error) {
      setBanner("拒绝投递失败：" + (error instanceof Error ? error.message : "请重试"));
    } finally {
      setPreviewBusy(false);
    }
  }

  // 自动应用只作用于「进入 auto 后新到达」的画布提议：切到 auto 本身不得静默应用
  // 已在等待的提议（显式「批准并对本会话自动应用」由 approveOpsForSession 直接应用）。
  // 生成卡仍看持久化「不再询问」偏好（G8 Auto-Allow）。失败退回手动卡，不重试。
  const autoHandledWaitRef = useRef<string | null>(null);
  useEffect(() => {
    if (!agentPreview || previewBusy) return;
    // 受限 editor 不得自动批准：卡片留在原地，由用户看到明确提示（后端 403 兜底）。
    if (approvalRestricted) return;
    const waitId = agentPreview.waitId ?? null;
    if (autoHandledWaitRef.current === waitId) return;
    autoHandledWaitRef.current = waitId;
    const autoAllowed = agentPreview.toolName === "workspace_propose_ops" ? permissionMode === "auto"
      : agentPreview.toolName === "request_generation" ? readGenerationAutoAllow()
        : false;
    if (!autoAllowed) return;
    applyAgentPreview().catch((error: unknown) => {
      if (agentPreview.toolName === "workspace_propose_ops") setPermissionMode("request_approval");
      setBanner(`自动应用失败（${error instanceof Error ? error.message : "未知错误"}），请手动确认。`);
    });
  }, [agentPreview, permissionMode, previewBusy, approvalRestricted]);

  function approveOpsForSession() {
    if (approvalRestricted) {
      setBanner("当前项目限制了协作者批准 Agent 操作，请联系项目所有者调整成员策略。");
      return;
    }
    setPermissionMode("auto"); void applyAgentPreview();
  }

  function undoAgentOperation() {
    const previous = agentSnapshots.at(-1);
    if (!previous) return;
    const marks = undoMarksRef.current;
    if (!isUntouchedSince(marks.get(previous), { workflow, worldbook })) {
      setBanner("画布在 Agent 操作之后已有改动，撤销会覆盖这些改动；请在对应消息上用「恢复」回到指定时刻。");
      return;
    }
    const restored = applyWorkspaceOps(
      { workflow, worldbook },
      [{ kind: "replace-workspace", workflow: previous.workflow, worldbook: previous.worldbook }],
    );
    setWorkflow(restored.workflow);
    setWorldbook(restored.worldbook);
    const below = agentSnapshots.at(-2);
    const carried = below && carryMarkBelow(marks.get(previous), marks.get(below), restored);
    if (below && carried) marks.set(below, carried);
    setAgentSnapshots((current) => current.slice(0, -1));
    setAgentMessages((current) => [...current, {
      id: `agent_message_${Date.now()}_undo`,
      role: "assistant",
      text: "已撤销上一组 Agent 操作。",
    }]);
    setBanner("已撤销 Agent 操作。");
  }

  /**
   * W2c 消息级 Restore：把画布恢复到该消息操作应用后的时刻。
   * 显式用户动作（不自动回滚）；恢复本身推一笔撤销快照，可用面板「撤销」还原。
   * 持久化快照已把媒体 URL 引用化为 assetId，回来后走既有 rehydrate 管道。
   */
  function restoreAgentMessage(message: AgentMessage) {
    const snapshot = message.snapshot;
    if (!snapshot) return;
    const entry = cloneWorkspaceSnapshot({ workflow, worldbook });
    setAgentSnapshots((current) => [...current, entry].slice(-8));
    const target = cloneWorkspaceSnapshot(snapshot.after);
    const restored = applyWorkspaceOps(
      { workflow, worldbook },
      [{ kind: "replace-workspace", workflow: target.workflow, worldbook: target.worldbook }],
    );
    const mark: AgentUndoMark = { applied: restored, base: { workflow, worldbook } };
    undoMarksRef.current.set(entry, mark);
    setWorkflow(restored.workflow);
    setWorldbook(restored.worldbook);
    setSelectedNodeId(null);
    setHighlightedNodeIds(new Set());
    setAgentMessages((current) => [...current, {
      id: `agent_message_${Date.now()}_restore`,
      role: "assistant",
      text: "已恢复到该条消息时刻的画布状态（可撤销）。",
    }]);
    setBanner("已恢复到该消息时刻的画布状态。");
    void rehydrateWorkflowMedia(restored.workflow).then((hydrated) => {
      if (hydrated === restored.workflow) return;
      mark.applied = { ...mark.applied, workflow: hydrated };
      setWorkflow(hydrated);
    });
  }

  return { applyAgentPreview, rejectAgentPreview, submitBatchApproval, undoAgentOperation, restoreAgentMessage, approveOpsForSession, disableAutoApprove: () => setPermissionMode("request_approval") };
}
