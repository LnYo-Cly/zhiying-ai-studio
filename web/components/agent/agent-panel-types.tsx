import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { AgentSendAttachment } from "@/lib/zhiying/studio-agent/types";
import type { AskUserPending } from "@/lib/zhiying/studio-agent/client";
import type { RunStreamState } from "@/lib/zhiying/studio-agent/run-stream-reducer";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";

export type AgentMentionItem = { id: string; label: string; kind: string };
export type AgentSessionItem = { id: string; title: string; updatedAt: string; lastMessageAt?: string | null };

/** 快捷提示词（空态 Suggestions 数据源）。 */
export const agentSuggestions = [
  { label: "🎬 导演台", prompt: "帮我规划这个场景的镜头和运镜" },
  { label: "📝 分镜", prompt: "请帮我把剧情拆成分镜脚本" },
  { label: "🖼️ 图片反推", prompt: "请描述当前选中图片的提示词，帮助我理解它的构成" },
  { label: "🎵 配音", prompt: "帮我给当前场景的台词生成配音" },
  { label: "➕ 角色节点", prompt: "添加一个角色节点" },
] as const;

/** 流式中的 assistant 消息（挂在消息栈末尾，run 终态后并入 messages）。 */
export type AgentLiveRun = { runId: string; state: RunStreamState };

export type AgentPanelProps = {
  messages: AgentMessage[];
  liveRun?: AgentLiveRun | null;
  preview: AgentOperationPreview | null;
  pendingAskUser?: AskUserPending | null;
  onAskUserAnswer?: (optionId?: string, freeText?: string) => void;
  canUndo: boolean;
  onSubmit: (text: string, attachments?: AgentSendAttachment[]) => void;
  /** 当前画布选中节点（作为「引用选中节点」附件入口）；null 时隐藏入口。 */
  attachableNode?: { id: string; label: string } | null;
  /** 当前会话 id（历史列表选中态）。 */
  selectedSessionId?: string | null;
  onApply: () => void;
  onCancel: () => void;
  onClear: () => void;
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
  models?: ModelCatalogItem[];
  currentModel?: string;
  onSwitchModel?: (modelId: string) => void;
};

/** parts 中 text 片段拼接（消息文本派生，同契约 content.text 派生规则）。 */
export function textFromParts(parts: { type: string; text?: string }[] | undefined): string {
  return (parts ?? []).filter((part) => part.type === "text").map((part) => part.text ?? "").join("");
}
