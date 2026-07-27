"use client";

import { Check, CornerDownLeft, Plus, RefreshCw, RotateCcw, Sparkles, Trash2, X, ChevronDown } from "lucide-react";
import { type DragEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { AgentMessage, AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";

export type AgentMentionItem = { id: string; label: string; kind: string };

const agentSuggestions = [
  { label: "补一个角色节点", prompt: "添加一个角色节点" },
  { label: "接入 3D 导演台", prompt: "把当前场景接入 3D 导演台" },
  { label: "生成视频候选", prompt: "生成视频候选" },
] as const;

const CAPABILITY_CARDS = [
  { icon: "🎬", title: "分镜脚本", desc: "把剧情拆成镜头" },
  { icon: "🖼️", title: "图片生成", desc: "文生图 / 图生图" },
  { icon: "🎥", title: "视频生成", desc: "Seedance / Kling" },
  { icon: "🎵", title: "语音合成", desc: "TTS 配音" },
  { icon: "💡", title: "创意建议", desc: "剧情和风格" },
] as const;

const TOOL_PRESETS = [
  { id: "director", icon: "🎬", label: "导演台", prompt: "帮我规划这个场景的镜头和运镜" },
  { id: "img-reverse", icon: "🖼️", label: "图片反推", prompt: "请描述当前选中图片的提示词，帮助我理解它的构成" },
  { id: "tts", icon: "🎵", label: "配音", prompt: "帮我给当前场景的台词生成配音" },
  { id: "storyboard", icon: "📝", label: "分镜", prompt: "请帮我把剧情拆成分镜脚本" },
] as const;

/** Render inline markdown: **bold**, `code` */
function renderInline(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-bold text-[#f1f1f2]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="rounded bg-[#303237] px-1 py-0.5 text-[10px] text-[#e0e1e4]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

/** Lightweight markdown renderer: **bold**, `code`, - lists, \n → <br/> */
function renderRichText(text: string): ReactNode {
  const lines = text.split("\n");
  const result: ReactNode[] = [];
  let listItems: ReactNode[] = [];
  let listKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    result.push(
      <ul key={`ul-${listKey++}`} className="ml-3 list-disc space-y-0.5">
        {listItems}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((line, idx) => {
    if (line.trimStart().startsWith("- ")) {
      listItems.push(<li key={`li-${idx}`}>{renderInline(line.trimStart().slice(2))}</li>);
    } else {
      flushList();
      result.push(<span key={`ln-${idx}`}>{renderInline(line)}</span>);
      if (idx < lines.length - 1) result.push(<br key={`br-${idx}`} />);
    }
  });
  flushList();

  return <>{result}</>;
}

export function AgentPanel({
  messages,
  preview,
  canUndo,
  onSubmit,
  onApply,
  onCancel,
  onClear,
  onUndo,
  contextTitle,
  focusToken,
  mentionItems = [],
  sessions,
  onSelectSession,
  models = [],
  currentModel,
  onSwitchModel,
}: {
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
  sessions?: Array<{ id: string; title: string; updatedAt: string; lastMessageAt?: string | null }>;
  onSelectSession?: (sessionId: string) => void;
  models?: ModelCatalogItem[];
  currentModel?: string;
  onSwitchModel?: (modelId: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState("");
  const [tab, setTab] = useState<"chat" | "history">("chat");
  const [mentions, setMentions] = useState<AgentMentionItem[]>([]);
  const [showModelDropdown, setShowModelDropdown] = useState(false);
  const mentionQuery = draft.match(/@([^\s@]*)$/u)?.[1] ?? null;
  const mentionSuggestions = useMemo(() => {
    const query = mentionQuery?.toLowerCase() ?? "";
    if (mentionQuery === null) return [];
    return mentionItems.filter((item) => item.label.toLowerCase().includes(query) || item.kind.toLowerCase().includes(query)).slice(0, 6);
  }, [mentionItems, mentionQuery]);

  const lastUserMessage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") return messages[i];
    }
    return null;
  }, [messages]);

  useEffect(() => {
    if (focusToken) inputRef.current?.focus();
  }, [focusToken]);

  function addMention(item: AgentMentionItem) {
    setMentions((current) => current.some((mention) => mention.id === item.id) ? current : [...current, item]);
    setDraft((current) => current.replace(/@([^\s@]*)$/u, ""));
    inputRef.current?.focus();
  }

  function submitPrompt() {
    const text = draft.trim();
    const prefix = mentions.map((mention) => `@${mention.label}`).join(" ");
    const payload = [prefix, text].filter(Boolean).join(" ").trim();
    if (!payload) return;
    onSubmit(payload);
    setDraft("");
    setMentions([]);
  }

  function handleDrop(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = event.dataTransfer.getData("application/x-zhiying-node") || event.dataTransfer.getData("application/x-zhiying-asset");
    const item = mentionItems.find((mention) => mention.id === id);
    if (item) addMention(item);
  }

  return (
    <div className="flex size-full min-h-0 flex-col bg-[#18191b] text-[#f1f1f2]">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#2a2c30] px-4 lg:pr-12">
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-md bg-[#e9e9ea] text-[#18191b]">
            <Sparkles className="size-3.5" />
          </span>
          <span className="text-xs font-black text-[#f1f1f2]">新对话</span>
        </div>
        <div className="flex items-center gap-2">
          {/* Model selector dropdown */}
          {models.length > 0 && onSwitchModel ? (
            <div className="relative">
              <button
                type="button"
                className="flex items-center gap-1.5 rounded-md border border-[#303237] bg-[#202225] px-2.5 py-1.5 text-[10px] font-bold text-[#9ca0a8] hover:bg-[#25272b] hover:text-white"
                onClick={() => setShowModelDropdown(!showModelDropdown)}
              >
                <span className="max-w-[120px] truncate">
                  {models.find(m => m.id === currentModel)?.displayName || currentModel || "选择模型"}
                </span>
                <ChevronDown className="size-3" />
              </button>
              {showModelDropdown ? (
                <div className="absolute right-0 top-full z-20 mt-1 w-48 overflow-hidden rounded-lg border border-[#34373d] bg-[#1b1d20] shadow-[0_12px_34px_rgba(0,0,0,0.38)]">
                  {models.map((model) => (
                    <button
                      key={model.id}
                      type="button"
                      className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-[#292c31] ${model.id === currentModel ? 'text-white' : 'text-[#d9dadd]'}`}
                      onClick={() => {
                        onSwitchModel(model.id);
                        setShowModelDropdown(false);
                      }}
                    >
                      <span className="truncate">{model.displayName}</span>
                      {model.id === currentModel ? (
                        <Check className="size-3 shrink-0 text-[#4ac994]" />
                      ) : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="flex items-center gap-1">
            <button
              type="button"
              className="grid size-8 place-items-center rounded-md text-[#858a93] transition hover:bg-[#25272b] hover:text-white"
              onClick={onClear}
              aria-label="清空对话"
              title="清空对话"
            >
              <Trash2 className="size-3.5" />
            </button>
            <button
              type="button"
              className="grid size-8 place-items-center rounded-md text-[#858a93] transition hover:bg-[#25272b] hover:text-white disabled:opacity-40"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="撤销"
              title="撤销"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 border-b border-[#2a2c30]">
        <button className={tab === "chat" ? "flex-1 border-b-2 border-white py-2 text-xs font-black text-white" : "flex-1 border-b-2 border-transparent py-2 text-xs font-bold text-[#777c85]"} onClick={() => setTab("chat")}>对话</button>
        <button className={tab === "history" ? "flex-1 border-b-2 border-white py-2 text-xs font-black text-white" : "flex-1 border-b-2 border-transparent py-2 text-xs font-bold text-[#777c85]"} onClick={() => setTab("history")}>历史</button>
      </div>

      {tab === "history" ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {(sessions ?? []).length === 0 ? (
            <div className="p-4 text-center text-xs text-[#777c85]">暂无历史会话</div>
          ) : (
            sessions!.map((s) => (
              <button key={s.id} className="flex w-full flex-col gap-0.5 border-b border-[#2a2c30] px-3 py-2.5 text-left transition hover:bg-[#25272b]" onClick={() => { onSelectSession?.(s.id); setTab("chat"); }}>
                <span className="truncate text-xs font-bold text-[#d9dadd]">{s.title}</span>
                <span className="text-[10px] text-[#6b7079]">{new Date(s.updatedAt).toLocaleString("zh-CN")}</span>
              </button>
            ))
          )}
        </div>
      ) : null}

      {tab === "chat" ? (
      <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
        {/* Tool presets bar — always visible */}
        <div className="flex gap-2 overflow-x-auto pb-3 pt-1">
          {TOOL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="shrink-0 rounded-md border border-[#303237] bg-[#202225] px-2.5 py-1 text-[10px] font-bold text-[#9ca0a8] hover:bg-[#2a2c30]"
              onClick={() => onSubmit(preset.prompt)}
            >
              {preset.icon} {preset.label}
            </button>
          ))}
        </div>

        {messages.length === 0 ? (
          <div className="py-4">
            <div className="mb-4 text-center text-sm font-bold text-[#c7cad0]">
              ✨ 我能帮你做什么？
            </div>
            <div className="grid grid-cols-3 gap-2">
              {CAPABILITY_CARDS.map((card) => (
                <div key={card.title} className="rounded-lg border border-[#303237] bg-[#202225] p-3">
                  <div className="text-lg">{card.icon}</div>
                  <div className="mt-1 text-xs font-bold text-[#c7cad0]">{card.title}</div>
                  <div className="mt-0.5 text-[10px] text-[#777c85]">{card.desc}</div>
                </div>
              ))}
            </div>
            <div className="mt-5 grid gap-2">
              {agentSuggestions.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  className="flex items-center justify-between rounded-lg border border-[#303237] bg-[#202225] px-3 py-2 text-left text-xs font-bold text-[#c7cad0] transition hover:border-[#555a63] hover:bg-[#272a2e] hover:text-white"
                  onClick={() => onSubmit(item.prompt)}
                >
                  <span>{item.label}</span>
                  <span className="text-[#777c85]">↗</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3 py-3">
            {messages.map((message) => (
              <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[92%] px-2.5 py-2 text-xs leading-5 ${
                    message.role === "user"
                      ? "rounded-[12px] rounded-br-sm bg-[#f1f1f2] text-[#18191b]"
                      : "rounded-[12px] rounded-bl-sm border border-[#303237] bg-[#202225] text-[#c9ccd2]"
                  }`}
                >
                  {message.role === "assistant" ? renderRichText(message.text) : message.text}
                </div>
              </div>
            ))}
          </div>
        )}

        {preview ? (
          <div
            className="rounded-xl border border-[#34373d] bg-[#202124] p-3 shadow-[0_18px_60px_rgba(0,0,0,0.22)]"
            data-agent-preview
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-black text-[#f1f1f2]">操作预览</div>
                <div className="mt-1 text-[11px] leading-4 text-[#858a93]">确认后再同步到画布。</div>
              </div>
              <span className="shrink-0 rounded-full border border-[#5a451f] bg-[#332714] px-2 py-0.5 text-[10px] font-bold text-[#f0cc78]">
                待确认
              </span>
            </div>

            <div className="mt-3 space-y-2">
              {preview.operations.map((operation) => (
                <div key={operation.id} className="rounded-lg border border-[#303237] bg-[#18191b] p-2.5">
                  <div className="flex gap-2.5">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#7dd3fc] shadow-[0_0_0_3px_rgba(125,211,252,0.12)]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-[#e0e1e4]">{operation.title}</span>
                        {operation.confirmRequired ? (
                          <span className="shrink-0 rounded bg-[#4a3516] px-1.5 py-0.5 text-[10px] font-bold text-[#f0cc78]">
                            需确认
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-[11px] leading-5 text-[#9ca0a8]">{operation.summary}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md bg-[#f1f1f2] text-xs font-bold text-[#18191b] hover:bg-white"
                onClick={onApply}
              >
                <Check className="size-3.5" />
                {preview.operations.some((operation) => operation.confirmRequired) ? "确认并应用" : "应用"}
              </button>
              <button
                type="button"
                className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[#35383e] px-2.5 text-xs font-bold text-[#858a93] hover:bg-[#2a2c30] hover:text-white"
                onClick={onCancel}
              >
                <X className="size-3.5" />
                取消
              </button>
            </div>
          </div>
        ) : null}
      </div>
      ) : null}

      <form
        className="shrink-0 border-t border-[#2a2c30] p-4"
        onDragOver={(event) => event.preventDefault()}
        onDrop={handleDrop}
        onSubmit={(event) => {
          event.preventDefault();
          submitPrompt();
        }}
      >
        {mentions.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {mentions.map((mention) => (
              <span key={mention.id} className="inline-flex items-center gap-1 rounded-full border border-[#3a4048] bg-[#262a30] px-2 py-1 text-[11px] font-bold text-[#cfd3da]">
                @{mention.label} · {mention.kind}
                <button type="button" className="text-[#858a93] hover:text-white" onClick={() => setMentions((current) => current.filter((item) => item.id !== mention.id))} aria-label={`移除 ${mention.label}`}>
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : null}
        <div className="flex items-center gap-2 rounded-lg border border-[#3b3e44] bg-[#202225] px-2.5 py-2 focus-within:border-[#858a93]">
          <button
            type="button"
            className="grid size-8 place-items-center rounded-md text-[#858a93] transition hover:bg-[#25272b] hover:text-white"
            onClick={() => onSubmit("帮我分析当前画布状态")}
            aria-label="分析画布"
            title="分析画布"
          >
            <Plus className="size-3.5" />
          </button>
          <button
            type="button"
            className="grid size-8 place-items-center rounded-md text-[#858a93] transition hover:bg-[#25272b] hover:text-white disabled:opacity-40"
            onClick={() => {
              if (lastUserMessage) onSubmit(lastUserMessage.text);
            }}
            disabled={!lastUserMessage}
            aria-label="重新发送上一条"
            title="重新发送上一条"
          >
            <RefreshCw className="size-3.5" />
          </button>
          <div className="relative min-w-0 flex-1">
          <input
            ref={inputRef}
            name="agent-prompt"
            autoComplete="off"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Backspace" && !draft && mentions.length) {
                event.preventDefault();
                setMentions((current) => current.slice(0, -1));
              }
              if (event.key === "Enter" && mentionSuggestions[0]) {
                event.preventDefault();
                addMention(mentionSuggestions[0]);
              }
            }}
            placeholder={contextTitle ? `围绕「${contextTitle}」告诉 Agent 下一步…` : "告诉 Agent 下一步…"}
            className="w-full bg-transparent text-xs text-[#e0e1e4] outline-none placeholder:text-[#777c85]"
          />
          {mentionSuggestions.length > 0 ? (
            <div className="absolute bottom-8 left-0 z-20 w-56 overflow-hidden rounded-lg border border-[#34373d] bg-[#1b1d20] shadow-[0_12px_34px_rgba(0,0,0,0.38)]">
              {mentionSuggestions.map((item) => (
                <button key={item.id} type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-[#d9dadd] hover:bg-[#292c31]" onClick={() => addMention(item)}>
                  <span className="truncate">@{item.label}</span>
                  <span className="shrink-0 text-[10px] text-[#777c85]">{item.kind}</span>
                </button>
              ))}
            </div>
          ) : null}
          </div>
          <button
            type="submit"
            className="grid size-7 place-items-center rounded-md bg-[#f1f1f2] text-[#18191b] hover:bg-white"
            aria-label="发送给 Agent"
            title="发送"
          >
            <CornerDownLeft className="size-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
}
