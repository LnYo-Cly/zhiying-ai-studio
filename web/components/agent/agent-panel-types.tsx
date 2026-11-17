import type { ReactNode } from "react";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AgentSendAttachment } from "@/lib/zhiying/studio-agent/types";
import type { AgentPendingAsync, AskUserAnswerInput, AskUserPending } from "@/lib/zhiying/studio-agent/client";
import type { RunStreamState, AgentBatchHint } from "@/lib/zhiying/studio-agent/run-stream-reducer";
import type { AgentPermissionMode, BatchApprovalDecisionBody, GenerationBatchItemView, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";

/** @ 面板候选：source 为分组键（node/asset/param/output…），description/previewUrl 缺席即不渲染。 */
export type AgentMentionItem = {
  id: string;
  label: string;
  kind: string;
  /** 来源色（@ 面板行与 chip 同色）；缺省中性。 */
  color?: string;
  /** 粗粒度来源：画布节点/资产/世界书/生成物/参数。 */
  source?: string;
  description?: string;
  previewUrl?: string;
};
export type AgentPanelPrefill = {
  token: number;
  text: string;
  attachments?: AgentSendAttachment[];
};
export type AgentSessionItem = {
  id: string;
  title: string;
  updatedAt: string;
  lastMessageAt?: string | null;
  status?: "active" | "archived" | "closed" | string;
};

/** 流式中的 assistant 消息（挂在消息栈末尾，run 终态后并入 messages）。 */
export type AgentLiveRun = {
  runId: string;
  state: RunStreamState;
  /** >0 表示 SSE 断线重连中（attempt 次数）。 */
  reconnectingAttempt?: number;
};

/** 运行中提交、等本轮结束后自动发送的消息。 */
export type AgentQueuedMessage = {
  id: string;
  text: string;
  attachments?: AgentSendAttachment[];
};

export type AgentPanelProps = {
  messages: AgentMessage[];
  liveRun?: AgentLiveRun | null;
  preview: AgentOperationPreview | null;
  pendingAskUser?: AskUserPending | null;
  /** durable ASYNC wait（H4）：生成任务进行中，Agent 挂起待 poller 唤醒续跑。 */
  pendingAsync?: AgentPendingAsync | null;
  onAskUserAnswer?: (answers: AskUserAnswerInput[]) => void;
  /** 发送/切会话/水合中：禁用输入与发送。 */
  busy?: boolean;
  canUndo: boolean;
  onSubmit: (text: string, attachments?: AgentSendAttachment[]) => void;
  /** 空态 Skill 卡 / 技能库「直接使用」：带 selectedSkillIds 立即提交。 */
  onUseSkill?: (skillId: string, name: string) => void;
  /** 技能库/斜杠快捷选择：只绑定会话 chips（先选后发），不触发提交。 */
  onSelectSkill?: (skillId: string, name: string) => void;
  /** 当前会话绑定的 Skill 芯片。 */
  sessionSkills?: Array<{ id: string; name: string }>;
  onRemoveSkill?: (skillId: string) => void;
  /** 当前画布选中节点（作为「引用选中节点」附件入口）；null 时隐藏入口。 */
  attachableNode?: { id: string; label: string } | null;
  /** 当前会话 id（历史列表选中态）。 */
  selectedSessionId?: string | null;
  /** 头部标题；缺省「新对话」。 */
  sessionTitle?: string | null;
  /** 重命名当前会话标题。 */
  onRenameSession?: (title: string) => void;
  /** 关闭面板（画布侧收起 Agent 面板）。 */
  onClose?: () => void;
  onApply: () => void;
  /** 拒绝审批：可选备注会随决议投递给续跑的 Agent（settleReason 的 user_denied note）。 */
  onCancel: (note?: string) => void;
  /** Y7-PR3 批量审批：带 quoteId + 逐项编辑的决议体（空选择即 reject）。 */
  onSubmitBatch?: (body: BatchApprovalDecisionBody) => Promise<void>;
  /** Y7-PR3 批生命周期提示：batch.submitted / batch.completed 驱动看板轮询启停。 */
  batchHint?: AgentBatchHint | null;
  /** 审批卡第三动作：批准当前预览并对本会话后续预览自动应用。 */
  onApproveSession?: () => void;
  /** 会话级权限模式（头部自动执行状态条 + 关闭入口 + 盾菜单回显）。 */
  permissionMode?: AgentPermissionMode;
  onDisableAutoApprove?: () => void;
  /** 盾菜单切换三档权限（只读 / 请求审批 / 自动执行）。 */
  onPermissionModeChange?: (mode: AgentPermissionMode) => void;
  /** 新建对话：归档当前会话并开新会话。 */
  onNewSession?: () => void;
  onUndo: () => void;
  contextTitle?: string | null;
  focusToken?: number;
  mentionItems?: AgentMentionItem[];
  /** 外部注入的预置 mention（跟随节点 / 多选添加到Chat）；数组引用变化时合并进当前 chips。 */
  presetMentions?: AgentMentionItem[];
  /** 输入框内按 Escape 时的外部处理（画布跟随态借此退出；键盘事件被输入框拦截，画布层收不到）。 */
  onInputEscape?: () => void;
  sessions?: AgentSessionItem[];
  onSelectSession?: (sessionId: string) => void;
  /** 从历史归档会话（非当前会话也可）。 */
  onRestoreSession?: (sessionId: string) => void;
  onArchiveSession?: (sessionId: string) => void;
  models?: ModelCatalogItem[];
  currentModel?: string;
  onSwitchModel?: (modelId: string) => void;
  /** 重试最后一次失败的用户消息。 */
  onRetryLast?: () => void;
  /** W2c 消息级回滚：消息携带快照时出现「恢复到此刻画布」动作。 */
  onRestoreMessage?: (message: AgentMessage) => void;
  /** 取消进行中的 run（SSE 收线 + 后端 soft-cancel）。 */
  onCancelRun?: () => void;
  /** 「在画布定位」：工具卡与批看板共用宿主定位（切回工作流视图 + 平移选中）。 */
  onLocateNode?: (nodeId: string) => void;
  /** 当前画布节点 id：工具结果里的节点已被删掉时不渲染定位按钮。 */
  canvasNodeIds?: ReadonlySet<string>;
  /** 批项 → 结果所在画布节点（宿主解析，看板不认识画布）。 */
  resolveItemNodeId?: (item: GenerationBatchItemView) => string | null;
  /** 画布节点 Composer 提交后注入 Agent 的一次性草稿和结构化上下文。 */
  prefill?: AgentPanelPrefill | null;
  /** 画布项目 id：输入框贴图走项目资产上传后入草稿附件；缺省/本地画布不启用贴图。 */
  projectId?: string | null;
  /** 输入框上方一行：宿主派生的本集阶段进度（null 时不占位）。 */
  planStrip?: ReactNode | null;
  /** 排队待发的消息；提供 onRemoveQueued 时运行中输入框保持可编辑，提交即入队。 */
  queuedMessages?: AgentQueuedMessage[];
  onRemoveQueued?: (id: string) => void;
  /** 出队那条发送失败后队列暂停；onResumeQueue 恢复。 */
  queuePaused?: boolean;
  onResumeQueue?: () => void;
};

/** parts 中 text 片段拼接（消息文本派生，同契约 content.text 派生规则）。 */
export function textFromParts(parts: { type: string; text?: string }[] | undefined): string {
  return (parts ?? []).filter((part) => part.type === "text").map((part) => part.text ?? "").join("");
}
