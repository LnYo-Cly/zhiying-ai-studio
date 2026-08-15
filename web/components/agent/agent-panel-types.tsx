import type { ReactNode } from "react";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";

export type AgentMentionItem = { id: string; label: string; kind: string };
export type AgentSessionItem = { id: string; title: string; updatedAt: string; lastMessageAt?: string | null };

export const agentSuggestions = [
  { label: "补一个角色节点", prompt: "添加一个角色节点" },
  { label: "接入 3D 导演台", prompt: "把当前场景接入 3D 导演台" },
  { label: "生成视频候选", prompt: "生成视频候选" },
] as const;

export const capabilityCards = [
  { icon: "🎬", title: "分镜脚本", desc: "把剧情拆成镜头" },
  { icon: "🖼️", title: "图片生成", desc: "文生图 / 图生图" },
  { icon: "🎥", title: "视频生成", desc: "Seedance / Kling" },
  { icon: "🎵", title: "语音合成", desc: "TTS 配音" },
  { icon: "💡", title: "创意建议", desc: "剧情和风格" },
] as const;

export const toolPresets = [
  { id: "director", icon: "🎬", label: "导演台", prompt: "帮我规划这个场景的镜头和运镜" },
  { id: "img-reverse", icon: "🖼️", label: "图片反推", prompt: "请描述当前选中图片的提示词，帮助我理解它的构成" },
  { id: "tts", icon: "🎵", label: "配音", prompt: "帮我给当前场景的台词生成配音" },
  { id: "storyboard", icon: "📝", label: "分镜", prompt: "请帮我把剧情拆成分镜脚本" },
] as const;

export function renderInline(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index} className="font-bold text-[#f1f1f2]">{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={index} className="rounded bg-[#303237] px-1 py-0.5 text-[10px] text-[#e0e1e4]">{part.slice(1, -1)}</code>;
    return <span key={index}>{part}</span>;
  });
}

export function renderRichText(text: string): ReactNode {
  const result: ReactNode[] = [];
  const lines = text.split("\n");
  let listItems: ReactNode[] = [];
  let listKey = 0;
  const flushList = () => {
    if (!listItems.length) return;
    result.push(<ul key={`ul-${listKey++}`} className="ml-3 list-disc space-y-0.5">{listItems}</ul>);
    listItems = [];
  };
  lines.forEach((line, index) => {
    if (line.trimStart().startsWith("- ")) listItems.push(<li key={`li-${index}`}>{renderInline(line.trimStart().slice(2))}</li>);
    else { flushList(); result.push(<span key={`line-${index}`}>{renderInline(line)}</span>); if (index < lines.length - 1) result.push(<br key={`break-${index}`} />); }
  });
  flushList();
  return <>{result}</>;
}

export type AgentPanelProps = {
  messages: AgentMessage[];
  preview: AgentOperationPreview | null;
  canUndo: boolean;
  onSubmit: (text: string) => void;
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
