"use client";

// Agent 面板输入区（对齐 LibTV §11.22.3 copilotKitInput 实测）：
// 表面 #212121 / 0.8px #525252 / r16；chips(Header) + 全宽输入面(Body) +
// 工具行(Footer：模型 | 引用选中节点 | 重发 | Send)。mention 建议下拉、
// 跟随 ESC、结构化附件 chips、拖拽添加 mention 保留。
// AI Elements PromptInput 标准三段组合（Header/Body/Footer），token 走 className。

import { Check, ChevronDown, Magnet, RefreshCw } from "lucide-react";
import Link from "next/link";
import type { ClipboardEvent, DragEvent, KeyboardEvent, ReactNode, RefObject } from "react";
import type { ChatStatus } from "ai";
import { Context, ContextContent, ContextContentBody, ContextContentFooter, ContextContentHeader, ContextTrigger } from "@/components/ai-elements/context";
import { ModelSelector, ModelSelectorContent, ModelSelectorEmpty, ModelSelectorGroup, ModelSelectorInput, ModelSelectorItem, ModelSelectorList, ModelSelectorTrigger } from "@/components/ai-elements/model-selector";
import { PromptInput, PromptInputBody, PromptInputButton, PromptInputFooter, PromptInputHeader, PromptInputSubmit, PromptInputTextarea } from "@/components/ai-elements/prompt-input";
import { ComposerChip } from "@/components/canvas/composer-shell";
import { ModelCostBadge, ModelVersionBadge } from "@/components/canvas/model-cost-badge";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";
import type { AgentMentionItem } from "./agent-panel-types";
import type { AgentSendAttachment, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { groupModelCatalog, modelCredentialReady } from "@/lib/zhiying/studio-agent/model-catalog";
import { Popover, PopoverContent } from "@/components/ui/popover";

export type AgentComposerProps = {
  draft: string;
  mentions: AgentMentionItem[];
  mentionSuggestions: AgentMentionItem[];
  /** combobox 高亮索引（↑↓/Enter 由 onTextareaKeyDown 处理）。 */
  mentionIndex?: number;
  onMentionIndexChange?: (index: number) => void;
  lastUserMessage: AgentMessage | null;
  contextTitle?: string | null;
  status?: ChatStatus;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onDraftChange: (value: string) => void;
  onTextareaKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onMention: (item: AgentMentionItem) => void;
  onRemoveMention: (id: string) => void;
  onSubmit: () => void;
  onRetry: () => void;
  onDrop: (event: DragEvent<HTMLFormElement>) => void;
  onInputEscape?: () => void;
  attachments?: AgentSendAttachment[];
  mentionItems?: AgentMentionItem[];
  attachableNode?: { id: string; label: string } | null;
  onAddNodeAttachment?: () => void;
  onRemoveAttachment?: (attachment: AgentSendAttachment) => void;
  /** Ctrl+V 贴图 → 项目资产附件（宿主已校验 projectId 可上传时才会传入）。 */
  onPasteImages?: (files: File[]) => void;
  /** 贴图上传在途：期间禁止提交并显示占位 chip。 */
  attachmentsUploading?: boolean;
  /** 会话绑定 Skill。 */
  sessionSkills?: Array<{ id: string; name: string }>;
  onRemoveSkill?: (skillId: string) => void;
  models?: ModelCatalogItem[];
  currentModel?: string;
  onSwitchModel?: (modelId: string) => void;
  /** 当前会话上下文用量（token）；Context 用量环随模型选择器放底栏（组件库设计位置）。 */
  usedTokens?: number | null;
  /** LibTV1.5 导演分身条插槽（AgentPanel 注入；composer 不认识人格语义）。 */
  directorBar?: ReactNode;
};

export function AgentPanelComposer({
  draft, mentions, mentionSuggestions, mentionIndex = 0, onMentionIndexChange, lastUserMessage, contextTitle, status, inputRef,
  onDraftChange, onTextareaKeyDown, onMention, onRemoveMention, onSubmit, onRetry, onDrop, onInputEscape,
  attachments, mentionItems = [], attachableNode, onAddNodeAttachment, onRemoveAttachment, onPasteImages, attachmentsUploading, sessionSkills, onRemoveSkill, models, currentModel, onSwitchModel, usedTokens, directorBar,
}: AgentComposerProps) {
  const currentModelItem = models?.find((model) => model.id === currentModel);
  const maxTokens = currentModelItem?.contextWindowTokens ?? null;
  const groupedModels = groupModelCatalog(models ?? []);
  const showContext = usedTokens != null && maxTokens != null && maxTokens > 0;
  const locked = status === "submitted" || status === "streaming";
  return (
    <div className="relative shrink-0 p-2" onDragOver={(event) => event.preventDefault()}>
      <PromptInput
        className="rounded-[16px] border-line-strong bg-surface-input dark:border-line-strong dark:bg-surface-input has-disabled:bg-surface-input dark:has-disabled:bg-surface-input"
        onSubmit={() => { if (!locked) onSubmit(); }}
        onDrop={onDrop}
      >
        {directorBar}
        {mentions.length > 0 || (attachments?.length ?? 0) > 0 || (sessionSkills?.length ?? 0) > 0 || attachmentsUploading ? (
          <PromptInputHeader className="px-2 pt-2">
            {attachmentsUploading ? <ComposerChip label="图片上传中…" kind="附件" /> : null}
            {(sessionSkills ?? []).map((skill) => (
              <ComposerChip key={skill.id} label={skill.name || skill.id} kind="Skill" onRemove={locked ? undefined : () => onRemoveSkill?.(skill.id)} />
            ))}
            {mentions.map((mention) => <ComposerChip key={mention.id} label={mention.label} kind={mention.kind} onRemove={locked ? undefined : () => onRemoveMention(mention.id)} />)}
            {(attachments ?? []).map((attachment) => (
              <ComposerChip
                key={attachmentKey(attachment)}
                label={attachmentLabel(attachment, mentionItems, attachableNode)}
                kind={attachment.kind === "asset" ? "资产引用" : "节点引用"}
                onRemove={locked ? undefined : () => onRemoveAttachment?.(attachment)}
              />
            ))}
          </PromptInputHeader>
        ) : null}
        <PromptInputBody>
          <PromptInputTextarea
            ref={inputRef}
            value={draft}
            disabled={locked}
            placeholder={locked ? (status === "streaming" ? "生成中…" : "处理中…") : contextTitle ? `围绕「${contextTitle}」告诉 Agent 下一步…` : "开始你的创作，或者 @ 引用工作流/节点/资源"}
            className="min-h-16 w-full border-none bg-transparent px-3 text-[14px] leading-[25.2px] text-ink outline-none placeholder:text-ink-muted disabled:cursor-not-allowed disabled:opacity-60 dark:bg-transparent"
            aria-label="Agent 输入"
            role="combobox"
            aria-expanded={mentionSuggestions.length > 0}
            aria-controls="mention-listbox"
            aria-activedescendant={mentionSuggestions.length > 0 ? `mention-option-${mentionIndex}` : undefined}
            onChange={(event) => onDraftChange(event.target.value)}
            onPaste={onPasteImages ? (event: ClipboardEvent<HTMLTextAreaElement>) => {
              const files = [...(event.clipboardData?.items ?? [])]
                .map((item) => item.kind === "file" ? item.getAsFile() : null)
                .filter((file): file is File => Boolean(file && file.type.startsWith("image/")));
              if (files.length) { event.preventDefault(); onPasteImages(files); }
            } : undefined}
            onKeyDown={(event) => {
              if (locked) return;
              if (event.key === "Escape" && onInputEscape && mentionSuggestions.length === 0) { event.preventDefault(); onInputEscape(); return; }
              onTextareaKeyDown(event);
            }}
          />
          {/* Popover：portal+outside-click+Escape 自带（此前手搓 listbox 无 outside-click/方向键翻转） */}
          <Popover open={mentionSuggestions.length > 0}>
            <PopoverContent side="top" align="start" className="w-56 p-1">
              <div id="mention-listbox" role="listbox" aria-label="引用建议">
                {mentionSuggestions.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={index === mentionIndex}
                    id={`mention-option-${index}`}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-[background-color,transform] duration-150 active:scale-[0.96] ${index === mentionIndex ? "bg-surface-card text-ink" : "text-ink-soft hover:bg-surface-card"}`}
                    onMouseEnter={() => onMentionIndexChange?.(index)}
                    onClick={() => onMention(item)}
                  >
                    <span className="truncate">@{item.label}</span>
                    <span className="shrink-0 text-[10px] text-ink-floor">{item.kind}</span>
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        </PromptInputBody>
        <PromptInputFooter className="px-2 pb-1.5 pt-1">
          {showContext ? (
            <Context usedTokens={usedTokens!} maxTokens={maxTokens!} modelId={currentModel}>
              <ContextTrigger size="icon-sm" variant="ghost" className="size-11 sm:size-6" aria-label="上下文用量" />
              <ContextContent>
                <ContextContentHeader />
                <ContextContentBody />
                <ContextContentFooter />
              </ContextContent>
            </Context>
          ) : null}
          {models && models.length > 0 && onSwitchModel ? (
            <ModelSelector>
              <ModelSelectorTrigger render={<PromptInputButton type="button" className="size-11 sm:size-8" tooltip="选择模型" aria-label="选择模型" />}>
                <ChevronDown className="size-4" />
              </ModelSelectorTrigger>
              <ModelSelectorContent title="切换模型">
                <ModelSelectorInput placeholder="搜索模型…" />
                <ModelSelectorList>
                  <ModelSelectorEmpty>无匹配模型</ModelSelectorEmpty>
                  {groupedModels.official.length ? <ModelSelectorGroup heading="官方模型">
                    {groupedModels.official.map((model) => <ModelItem key={model.id} model={model} currentModel={currentModel} onSelect={onSwitchModel} />)}
                  </ModelSelectorGroup> : null}
                  <ModelSelectorGroup heading="我的模型">
                    {groupedModels.user.length
                      ? groupedModels.user.map((model) => <ModelItem key={model.id} model={model} currentModel={currentModel} onSelect={onSwitchModel} />)
                      : <div className="px-3 py-2 text-xs text-muted-foreground">
                          暂无我的模型 ·{" "}
                          <Link href="/settings" className="text-foreground underline underline-offset-2 transition hover:opacity-80">
                            接入自己的密钥
                          </Link>
                        </div>}
                  </ModelSelectorGroup>
                </ModelSelectorList>
              </ModelSelectorContent>
            </ModelSelector>
          ) : null}
          {attachableNode ? <PromptInputButton type="button" className="size-11 sm:size-8" tooltip={{ content: `引用选中节点「${attachableNode.label}」`, shortcut: "结构化上下文" }} onClick={onAddNodeAttachment} disabled={locked}><Magnet className="size-4" /></PromptInputButton> : null}
          <PromptInputButton type="button" className="size-11 sm:size-8" tooltip="重新发送上一条" onClick={onRetry} disabled={locked || !lastUserMessage}><RefreshCw className="size-4" /></PromptInputButton>
          <div className="min-w-0 flex-1" />
          <PromptInputSubmit status={status} disabled={attachmentsUploading || (!draft.trim() && mentions.length === 0 && (attachments?.length ?? 0) === 0) || status === "submitted" || status === "streaming"} className="size-11 rounded-full bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40 sm:size-7" aria-label={status === "streaming" ? "生成中" : status === "submitted" ? "处理中" : "发送给 Agent"} title={status === "streaming" ? "生成中，请等待本轮完成" : status === "submitted" ? "处理中，请稍候" : "发送给 Agent"} />
        </PromptInputFooter>
      </PromptInput>
    </div>
  );
}

function attachmentKey(attachment: AgentSendAttachment): string {
  return `${attachment.kind}:${attachment.assetId ?? attachment.nodeId ?? ""}`;
}

function attachmentLabel(
  attachment: AgentSendAttachment,
  mentionItems: AgentMentionItem[],
  attachableNode: { id: string; label: string } | null | undefined,
): string {
  const id = attachment.assetId ?? attachment.nodeId ?? "";
  const nodeLabel = attachableNode && attachableNode.id === attachment.nodeId ? attachableNode.label : id;
  return attachment.label
    ?? mentionItems.find((item) => item.id === id)?.label
    ?? nodeLabel;
}

function ModelItem({ model, currentModel, onSelect }: { model: ModelCatalogItem; currentModel?: string; onSelect: (modelId: string) => void }) {
  // BYOK 常驻条目凭据未就绪：可见不可选，行内 CTA 引导去设置页配置密钥。
  if (!modelCredentialReady(model)) {
    return (
      <div aria-disabled="true" title="该模型需要先在设置页配置平台密钥" className="flex items-center gap-2 px-2 py-1.5 text-sm opacity-50">
        <span className="min-w-0 flex-1 truncate">{model.displayName}</span>
        <ModelVersionBadge model={model} />
        <ModelCostBadge model={model} />
        <Link href="/settings" className="shrink-0 text-[11px] text-foreground underline underline-offset-2 transition hover:opacity-80">去设置页配置密钥</Link>
      </div>
    );
  }
  return <ModelSelectorItem value={model.id} onSelect={() => onSelect(model.id)}>
    <span className="min-w-0 flex-1 truncate">{model.displayName}</span>
    <ModelVersionBadge model={model} />
    <ModelCostBadge model={model} />
    {model.id === currentModel ? <Check className="ml-auto size-3.5" /> : null}
  </ModelSelectorItem>;
}
