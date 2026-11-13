// 会话历史/水合纯函数：不依赖 React，供 use-agent-session 与切会话复用。

import * as studioAgentApi from "@/lib/zhiying/studio-agent/client";
import type { AgentPendingAsync, AskUserPending } from "@/lib/zhiying/studio-agent/client";
import type { AgentApproval, AgentPermissionMode } from "@/lib/zhiying/studio-agent/types";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import { previewFromApproval, type AgentMessage } from "@/lib/zhiying/agent-operation-model";
import { loadAgentSnapshots, type AgentSnapshotRecord } from "@/lib/zhiying/agent-snapshot-store";
import { textFromParts } from "@/components/agent/agent-panel-types";

/** 问卷 optionId → 题面 label（兜底返回 optionId 本身）。 */
export function optionLabel(request: AskUserPending["request"], optionId?: string): string {
  if (!optionId) return "";
  const pools = request.questions?.length ? request.questions : [{ options: request.options }];
  for (const question of pools) {
    const hit = question.options?.find((option) => option.id === optionId);
    if (hit) return hit.label;
  }
  return optionId;
}

/** 历史 assistant 消息 → 面板消息（含 parts 派生）。ask_user 题面由问卷权威渲染，不作气泡复读。 */
export function messagesFromHistory(messages: Awaited<ReturnType<typeof studioAgentApi.listMessages>>): AgentMessage[] {
  return messages.filter((message) => message.role !== "ask_user").map((message) => {
    const content = (message.content ?? {}) as Record<string, unknown>;
    const parts = Array.isArray(content.parts) ? (content.parts as AgentMessage["parts"]) : undefined;
    const text = String(content.text || "") || textFromParts(parts);
    const warning = typeof content.warning === "string" && content.warning ? content.warning : undefined;
    return { id: message.id, role: message.role === "assistant" ? "assistant" : "user", text, parts: message.role === "assistant" ? parts : undefined, tokenInput: message.tokenInput ?? null, tokenOutput: message.tokenOutput ?? null, cacheReadTokens: message.cacheReadTokens ?? null, cacheCreationTokens: message.cacheCreationTokens ?? null, reasoningTokens: message.reasoningTokens ?? null, creditsCharged: message.creditsCharged ?? null, warning } as AgentMessage;
  });
}

/**
 * W2c：把本地持久化的快照按 tool part 的 callId 回挂到水合消息上——
 * 「已批准并应用」回执消息是端上瞬态，服务端历史里锚点是 workspace_propose_ops
 * 工具调用的 callId。
 */
export function attachSnapshotsToMessages(messages: AgentMessage[], records: AgentSnapshotRecord[]): AgentMessage[] {
  if (!records.length) return messages;
  const byCallId = new Map(records.map((record) => [record.callId, record]));
  return messages.map((message) => {
    const toolPart = message.parts?.find((part) => part.type === "tool" && byCallId.has(part.callId));
    if (!toolPart || toolPart.type !== "tool") return message;
    const record = byCallId.get(toolPart.callId);
    return record ? { ...message, snapshot: { callId: toolPart.callId, before: record.before, after: record.after } } : message;
  });
}

/** 会话水合：历史消息 + pending 问卷/审批/异步生成 + 未终态 run（供刷新/切会话复用）。 */
export async function loadSessionSnapshot(sessionId: string, storage?: Storage | null) {
  const [remote, pending, approvals, pendingAsyncWait, openRun] = await Promise.all([
    studioAgentApi.listMessages(sessionId),
    studioAgentApi.listPendingAskUser(sessionId).catch(() => [] as AskUserPending[]),
    studioAgentApi.listPendingApprovals(sessionId).catch(() => [] as AgentApproval[]),
    studioAgentApi.listPendingAsync(sessionId).catch(() => null as AgentPendingAsync | null),
    studioAgentApi.getOpenRun(sessionId).catch(() => null),
  ]);
  // SSR 安全：storage 只在客户端水合路径传入，缺省不碰 localStorage。
  const messages = attachSnapshotsToMessages(messagesFromHistory(remote), loadAgentSnapshots(storage, sessionId));
  const approval = approvals[0] ?? null;
  const preview = approval ? previewFromApproval(approval) : null;
  const ask = pending.find((item) => item.status === "pending") ?? pending[0] ?? null;
  // 挂起 run 的 id 是取消目标；openRun 为 waiting_async 时带上。
  const pendingAsync = pendingAsyncWait
    ? { ...pendingAsyncWait, runId: openRun?.status === "waiting_async" ? openRun.id : undefined }
    : null;
  return { messages, preview, pendingAskUser: ask, pendingApproval: approval, pendingAsync, openRun };
}

export type SessionListItem = {
  id: string;
  title: string;
  updatedAt: string;
  lastMessageAt?: string | null;
  status?: string;
  /** 会话持久化模型选择；切会话时回灌模型选择器。 */
  modelId?: string;
  selectedSkillIds?: string[];
  /** 会话持久化权限模式；切会话时回灌权限菜单（不跨会话继承授权）。 */
  permissionMode?: AgentPermissionMode;
};

export function toSessionListItems(sessions: Awaited<ReturnType<typeof studioAgentApi.listSessions>>): SessionListItem[] {
  return sessions.map((session) => ({
    id: session.id,
    title: session.title,
    updatedAt: session.updatedAt,
    lastMessageAt: session.lastMessageAt,
    status: session.status,
    modelId: session.modelId,
    selectedSkillIds: session.selectedSkillIds ?? [],
    permissionMode: session.permissionMode ?? DEFAULT_AGENT_PERMISSION_MODE,
  }));
}

/** 新建/未知会话的默认权限：请求审批（写操作逐项确认）。 */
export const DEFAULT_AGENT_PERMISSION_MODE: AgentPermissionMode = "request_approval";

/** 会话持久化权限模式回灌；缺省按默认请求审批。 */
export function permissionModeFromSessionList(sessionId: string | null, sessions: SessionListItem[]): AgentPermissionMode {
  return sessions.find((item) => item.id === sessionId)?.permissionMode ?? DEFAULT_AGENT_PERMISSION_MODE;
}

export function pickActiveSessionId(
  sessions: Awaited<ReturnType<typeof studioAgentApi.listSessions>>,
  preferredId: string | null,
): string | null {
  const active = sessions.filter((session) => session.status === "active");
  if (!active.length) return null;
  if (preferredId && active.some((session) => session.id === preferredId)) return preferredId;
  return active[0].id;
}

export type SessionSkill = { id: string; name: string };

export function mergeSessionSkill(current: SessionSkill[], skillId: string, name: string): SessionSkill[] {
  return current.some((skill) => skill.id === skillId) ? current : [...current, { id: skillId, name }];
}

export function skillsFromSessionList(sessionId: string | null, sessions: SessionListItem[]): SessionSkill[] {
  const hit = sessionId ? sessions.find((session) => session.id === sessionId) : null;
  return (hit?.selectedSkillIds ?? []).map((id) => ({ id, name: id }));
}

export function skillIdsOf(skills: SessionSkill[]): string[] {
  return skills.map((skill) => skill.id);
}

/** 会话持久化 modelId 回灌模型选择器；会话未记录模型时不动当前选择。 */
export function applySessionModel(sessionId: string | null, sessions: SessionListItem[], setCurrentModel: (modelId: string) => void) {
  const modelId = sessions.find((item) => item.id === sessionId)?.modelId;
  if (modelId) setCurrentModel(modelId);
}

/** 世界书条目快照上限与 details 截断长度（与后端注入段约定一致）。 */
const WORLDBOOK_SNAPSHOT_MAX_ENTRIES = 20;
const WORLDBOOK_SNAPSHOT_DETAIL_CHARS = 200;

/** 快照中的世界书条目摘要：后端整段拼进 Agent 上下文，@标题 只是注意力引导。 */
export type WorldbookSnapshotEntry = {
  id: string;
  kind: string;
  title: string;
  summary: string;
  details: string;
  tags: string[];
};

export function worldbookSnapshotEntries(worldbook: Pick<WorldbookDocument, "entries"> | undefined): WorldbookSnapshotEntry[] {
  return (worldbook?.entries ?? []).slice(0, WORLDBOOK_SNAPSHOT_MAX_ENTRIES).map((entry) => ({
    id: entry.id,
    kind: entry.kind,
    title: entry.title,
    summary: entry.summary,
    details: entry.details.length > WORLDBOOK_SNAPSHOT_DETAIL_CHARS
      ? `${entry.details.slice(0, WORLDBOOK_SNAPSHOT_DETAIL_CHARS)}…`
      : entry.details,
    tags: entry.tags,
  }));
}

export function workspaceSnapshotPayload(
  workflow: { title: string; prompt?: string; nodes: Array<{ id: string; kind: string; title: string; status: string; content?: unknown }>; edges: unknown[] },
  selectedNodeId: string | null,
  worldbook?: Pick<WorldbookDocument, "entries">,
) {
  const selected = selectedNodeId ? workflow.nodes.find((node) => node.id === selectedNodeId) : undefined;
  return {
    title: workflow.title,
    prompt: workflow.prompt,
    nodeCount: workflow.nodes.length,
    edgeCount: workflow.edges.length,
    selectedNodeId,
    // Agent 感知选中节点（Octo 方向）：详情注入让「改改这个」有真上下文
    selectedNode: selected ? { id: selected.id, kind: selected.kind, title: selected.title, status: selected.status, detail: nodeDetailSummary(selected) } : null,
    nodes: workflow.nodes.slice(0, 30).map((node) => ({ id: node.id, kind: node.kind, title: node.title, status: node.status })),
    worldbookEntryCount: worldbook?.entries.length ?? 0,
    worldbookEntries: worldbookSnapshotEntries(worldbook),
  };
}

/** 选中节点内容摘要（限长）——按 kind 提取用户最可能指涉的字段。 */
function nodeDetailSummary(node: { kind: string; title: string; content?: unknown }): string {
  const content = node.content as Record<string, unknown> | undefined;
  if (!content || typeof content !== "object") return "";
  const clip = (value: unknown, max = 400): string => {
    const text = typeof value === "string" ? value : value == null ? "" : JSON.stringify(value);
    return text.length > max ? text.slice(0, max) + "…" : text;
  };
  if (content.kind === "image" || content.kind === "video") return clip(content.prompt);
  if (content.kind === "text") return clip(typeof content.body === "string" ? content.body : "");
  if (content.kind === "audio") return clip(content.text);
  if (content.kind === "character") {
    const profile = content.profile as Record<string, unknown> | undefined;
    return profile ? clip([profile.name, profile.appearance, profile.personality].filter(Boolean).join("；")) : "";
  }
  if (content.kind === "script" && Array.isArray(content.scenes)) {
    const shots = (content.scenes as Array<Record<string, unknown>>).flatMap((scene) =>
      Array.isArray(scene.shots) ? (scene.shots as Array<Record<string, unknown>>).slice(0, 3) : []);
    return clip(shots.map((shot) => `#${shot.number ?? "?"} ${shot.visual ?? ""}`).join(" / "));
  }
  return "";
}

export function askUserDisplayText(
  request: AskUserPending["request"],
  answers: Array<{ optionIds?: string[]; freeText?: string }>,
) {
  return answers
    .map((answer) => [
      ...(answer.optionIds ?? []).map((optionId) => optionLabel(request, optionId)),
      answer.freeText ?? "",
    ].filter(Boolean).join("、"))
    .filter(Boolean)
    .join("；") || "已回答";
}
