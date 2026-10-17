import type { AgentApproval, AgentRun } from "./types";
import {
  answerAskUser,
  cancelRun,
  deliverApproval,
  getRun,
  listPendingApprovals,
  listPendingAskUser,
  sendMessage,
  type AskUserPending,
} from "./client";

/**
 * 节点业务任务契约（smart-clip / director）：节点内联任务条提交的 typed 请求。
 * 语义边界：节点任务走节点自己的业务执行（harness durable execution），
 * 不是全局 Agent 面板的一次聊天输入。当前复用 studio-agent 的
 * session/run/ask-user/approval/async wait 传输面；workspaceSnapshot.taskScope
 * 携带节点业务域标记，供后端按 preset 分派业务 Agent。
 */

export type NodeTaskBusinessKind = "smart-clip" | "director";

export interface NodeTaskRequest {
  nodeId: string;
  nodeKind: NodeTaskBusinessKind;
  instruction: string;
  /** 幂等键：同一次提交重发去重（网络重试/重复点击）。 */
  clientRequestId: string;
}

/** 任务句柄：会话内一条 durable run。 */
export interface NodeTaskHandle {
  sessionId: string;
  runId: string;
}

/** 任务条状态视图：run 终态 + 当前等待的输入/审批。 */
export interface NodeTaskState {
  status: AgentRun["status"];
  error?: string;
  /** waiting_user：Agent 提出的待回答问题（按 runId 过滤）。 */
  askUser?: AskUserPending;
  /** waiting_approval：待审批的写操作（取最新 pending）。 */
  approval?: AgentApproval;
}

export function createNodeTaskRequest(nodeId: string, nodeKind: NodeTaskBusinessKind, instruction: string): NodeTaskRequest {
  return { nodeId, nodeKind, instruction, clientRequestId: crypto.randomUUID() };
}

/** 提交节点任务：message + node 附件 + taskScope 业务域标记。 */
export async function submitNodeTask(
  sessionId: string,
  request: NodeTaskRequest,
  workspaceSnapshot?: Record<string, unknown>,
): Promise<NodeTaskHandle> {
  const sent = await sendMessage(sessionId, {
    text: request.instruction,
    attachments: [{ kind: "node", nodeId: request.nodeId }],
    clientRequestId: request.clientRequestId,
    workspaceSnapshot: {
      ...(workspaceSnapshot ?? {}),
      taskScope: { kind: "node-task", nodeId: request.nodeId, nodeKind: request.nodeKind },
    },
  });
  return { sessionId, runId: sent.run.id };
}

/** 轮询任务状态；waiting 态附带拉取当前等待载荷。 */
export async function getNodeTaskState(sessionId: string, runId: string): Promise<NodeTaskState> {
  const run = await getRun(runId);
  const state: NodeTaskState = {
    status: run.status,
    error: run.errorMessage ?? undefined,
  };
  if (run.status === "waiting_user") {
    const pendings = await listPendingAskUser(sessionId).catch(() => [] as AskUserPending[]);
    state.askUser = pendings.find((pending) => pending.runId === runId) ?? pendings[0];
  }
  if (run.status === "waiting_approval") {
    const approvals = await listPendingApprovals(sessionId).catch(() => [] as AgentApproval[]);
    state.approval = approvals[approvals.length - 1];
  }
  return state;
}

/** waiting_user 回答：deliver 后同一条 execution 续跑，返回新 run。 */
export async function deliverNodeTaskAnswer(askUserId: string, freeText: string): Promise<NodeTaskHandle> {
  const res = await answerAskUser(askUserId, { freeText });
  return { sessionId: res.run.sessionId, runId: res.run.id };
}

/** waiting_approval 裁决：approve/reject（可带拒绝备注）后续跑，返回新 run。 */
export async function deliverNodeTaskApproval(sessionId: string, waitId: string, decision: "approve" | "reject", note?: string): Promise<NodeTaskHandle> {
  const res = await deliverApproval(sessionId, waitId, note ? { decision, note } : { decision });
  return { sessionId, runId: res.run.id };
}

export function cancelNodeTask(runId: string) {
  return cancelRun(runId);
}
