"use client";

// Agent 面板输入区（对齐影策截图）：圆角输入面 + 顶部拖高手柄 + 紧凑工具栏
// [模型 · 盾权限 · Skills(n)] | [上下文环 · 引用节点 · 重发 · 发送/停止]。
// mention/附件/skill chips、@ 引用建议、拖入、贴图、中文 IME 行为保留；
// `/`、`、` 唤起技能快捷选择（只绑定 chips，不提交）；发送/停止走真实 run 状态。

import { Magnet, RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ClipboardEvent, DragEvent, KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react";
import type { ChatStatus } from "ai";
import { PromptInput, PromptInputBody, PromptInputButton, PromptInputFooter, PromptInputHeader, PromptInputSubmit, PromptInputTextarea } from "@/components/ai-elements/prompt-input";
import { ComposerChip, ComposerSelectorButton } from "@/components/canvas/composer-shell";
import type { AgentMessage } from "@/lib/zhiying/agent-operation-model";
import type { AgentMentionItem } from "./agent-panel-types";
import type { AgentSendAttachment, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { AgentContextMeter } from "./agent-context-meter";
import { AgentModelPicker } from "./agent-model-picker";
import { AgentPermissionMenu } from "./agent-permission-menu";
import { AgentSkillLibrary } from "./agent-skill-library";
import { usePortalSkills } from "./agent-portal-skills";
import { MentionSuggestionPopover, SlashSkillPopover } from "./agent-composer-suggestions";
import type { PortalSkill } from "./agent-skill-cards";

const HEIGHT_MIN = 60;
const HEIGHT_MAX = 240;
const HEIGHT_DEFAULT = 84;
// 句尾 `/词` 或 `、词`（词边界触发）：与 @ mention 触发正交，@内 `、` 不误判。
const SLASH_PATTERN = /(?:^|\s)[/、]([^\s/、]*)$/;

export type AgentComposerProps = {
  draft: string;
  mentions: AgentMentionItem[];
  mentionSuggestions: AgentMentionItem[];
  /** combobox 高亮索引（↑↓/Enter 由 onTextareaKeyDown 处理）。 */
  mentionIndex?: number;
  onMentionIndexChange?: (index: number) => void;
  onDismissMentions?: () => void;
  lastUserMessage: AgentMessage | null;
  contextTitle?: string | null;
  status?: ChatStatus;
  /** 锁定原因提示（问卷/待审批/异步等待/忙碌），输入区禁用期间展示。 */
  lockedHint?: string | null;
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
  /** 选择（绑定）技能：只更新 chips，发送时才随请求提交 skill ids。 */
  onSelectSkill?: (skillId: string, name: string) => void;
  onRemoveSkill?: (skillId: string) => void;
  /** 显式快捷入口：绑定技能并立即按它发起一轮（沿用空态卡语义）。 */
  onQuickUseSkill?: (skillId: string, name: string) => void;
  models?: ModelCatalogItem[];
  currentModel?: string;
  onSwitchModel?: (modelId: string) => void;
  /** 上次请求服务端报告的输入 token（非预测、非计费）。 */
  usedTokens?: number | null;
  /** 有可取消目标（liveRun.runId 或 pendingAsync.runId）时传入；点击停止=取消该 run。 */
  onStop?: () => void;
  /** 会话级画布操作自动应用开关（仅画布 ops，不含生成/删除）。 */
  opsAutoApprove?: boolean;
  onOpsAutoApproveChange?: (enabled: boolean) => void;
  /** LibTV1.5 导演分身条插槽（AgentPanel 注入；composer 不认识人格语义）。 */
  directorBar?: ReactNode;
};

export function AgentPanelComposer({
  draft, mentions, mentionSuggestions, mentionIndex = 0, onMentionIndexChange, onDismissMentions, lastUserMessage, contextTitle, status, lockedHint, inputRef,
  onDraftChange, onTextareaKeyDown, onMention, onRemoveMention, onSubmit, onRetry, onDrop, onInputEscape,
  attachments, mentionItems = [], attachableNode, onAddNodeAttachment, onRemoveAttachment, onPasteImages, attachmentsUploading,
  sessionSkills, onSelectSkill, onRemoveSkill, onQuickUseSkill, models, currentModel, onSwitchModel, usedTokens, onStop, opsAutoApprove, onOpsAutoApproveChange, directorBar,
}: AgentComposerProps) {
  const currentModelItem = models?.find((model) => model.id === currentModel);
  const maxTokens = currentModelItem?.contextWindowTokens ?? null;
  const locked = status === "submitted" || status === "streaming";
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [inputHeight, setInputHeight] = useState(HEIGHT_DEFAULT);
  const skills = usePortalSkills();
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);

  // `/词`、`、词` 尾部触发技能快捷建议；与 mention 互斥（触发符不同）。
  const slashQuery = locked || mentionSuggestions.length ? null : draft.match(SLASH_PATTERN)?.[1] ?? null;
  const slashSuggestions = useMemo(() => {
    if (slashQuery === null) return [];
    const query = slashQuery.toLowerCase();
    return skills.skills.filter((skill) => skill.available !== false
      && (skill.name.toLowerCase().includes(query) || (skill.description ?? "").toLowerCase().includes(query))).slice(0, 6);
  }, [slashQuery, skills.skills]);
  const slashOpen = slashQuery !== null && !slashDismissed;
  useEffect(() => { if (slashOpen) skills.ensureLoaded(); }, [slashOpen, skills]);
  useEffect(() => { setSlashIndex(0); setSlashDismissed(false); }, [slashQuery]);

  function pickSlashSkill(skill: PortalSkill) {
    onSelectSkill?.(skill.id, skill.name);
    onDraftChange(draft.replace(SLASH_PATTERN, ""));
    inputRef.current?.focus();
  }

  function startResize(down: ReactPointerEvent<HTMLDivElement>) {
    down.preventDefault();
    const startY = down.clientY;
    const startHeight = inputHeight;
    const clamp = (value: number) => Math.min(HEIGHT_MAX, Math.max(HEIGHT_MIN, Math.round(value)));
    const onMove = (move: PointerEvent) => setInputHeight(clamp(startHeight + (startY - move.clientY)));
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function onHandleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 60 : 12;
    const next = event.key === "ArrowUp" ? inputHeight + step : event.key === "ArrowDown" ? inputHeight - step : null;
    if (next === null) return;
    event.preventDefault();
    setInputHeight(Math.min(HEIGHT_MAX, Math.max(HEIGHT_MIN, next)));
  }

  function onTextareaKeyDownLocal(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (locked || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    // 斜杠技能建议打开期间接管 ↑↓/Enter/Esc（与 mention combobox 同一手势集）。
    if (slashOpen && slashSuggestions.length) {
      if (event.key === "ArrowDown") { event.preventDefault(); setSlashIndex((i) => (i + 1) % slashSuggestions.length); return; }
      if (event.key === "ArrowUp") { event.preventDefault(); setSlashIndex((i) => (i - 1 + slashSuggestions.length) % slashSuggestions.length); return; }
      if (event.key === "Enter") { event.preventDefault(); pickSlashSkill(slashSuggestions[Math.min(slashIndex, slashSuggestions.length - 1)]); return; }
      if (event.key === "Escape") { event.preventDefault(); onDraftChange(draft.replace(SLASH_PATTERN, "")); return; }
    } else if (slashOpen && event.key === "Escape") {
      event.preventDefault(); onDraftChange(draft.replace(SLASH_PATTERN, "")); return;
    }
    if (event.key === "Escape" && onInputEscape && mentionSuggestions.length === 0) { event.preventDefault(); onInputEscape(); return; }
    onTextareaKeyDown(event);
  }

  const skillCount = sessionSkills?.length ?? 0;
  return (
    <div className="relative shrink-0 p-2" onDragOver={(event) => event.preventDefault()}>
      <PromptInput
        className="rounded-[16px] border-line-strong bg-surface-input dark:border-line-strong dark:bg-surface-input has-disabled:bg-surface-input dark:has-disabled:bg-surface-input"
        onSubmit={() => { if (!locked) onSubmit(); }}
        onDrop={onDrop}
      >
        {/* 输入区高度手柄：截图顶部居中 pill，60–240px，支持拖动与方向键。 */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="调整输入区高度"
          aria-valuenow={inputHeight}
          aria-valuemin={HEIGHT_MIN}
          aria-valuemax={HEIGHT_MAX}
          tabIndex={0}
          data-composer-resize
          className="absolute left-1/2 top-1 z-10 h-4 w-14 -translate-x-1/2 cursor-row-resize touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
          onPointerDown={startResize}
          onKeyDown={onHandleKeyDown}
        >
          <span aria-hidden="true" className="absolute left-1/2 top-1.5 h-1 w-8 -translate-x-1/2 rounded-full bg-ink/20" />
        </div>
        {directorBar}
        {mentions.length > 0 || (attachments?.length ?? 0) > 0 || skillCount > 0 || attachmentsUploading ? (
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
          <div className="w-full overflow-y-auto" style={{ height: inputHeight }} data-composer-scroll>
            <PromptInputTextarea
              ref={inputRef}
              value={draft}
              disabled={locked}
              placeholder={locked ? (lockedHint ?? (status === "streaming" ? "生成中…" : "处理中…")) : contextTitle ? `围绕「${contextTitle}」告诉 Agent 下一步…` : "输入操作指导；@ 引用画布节点/资产，/ 或 、 选择 Skills"}
              className="min-h-8 max-h-none w-full border-none bg-transparent px-3 text-[14px] leading-[25.2px] text-ink outline-none placeholder:text-ink-muted disabled:cursor-not-allowed disabled:opacity-60 dark:bg-transparent"
              aria-label="Agent 输入"
              role="combobox"
              aria-expanded={mentionSuggestions.length > 0 || slashOpen}
              aria-controls={mentionSuggestions.length > 0 ? "mention-listbox" : "skill-listbox"}
              aria-activedescendant={mentionSuggestions.length > 0 ? `mention-option-${mentionIndex}` : slashOpen ? `skill-option-${slashIndex}` : undefined}
              onChange={(event) => onDraftChange(event.target.value)}
              onPaste={onPasteImages ? (event: ClipboardEvent<HTMLTextAreaElement>) => {
                const files = [...(event.clipboardData?.items ?? [])]
                  .map((item) => item.kind === "file" ? item.getAsFile() : null)
                  .filter((file): file is File => Boolean(file && file.type.startsWith("image/")));
                if (files.length) { event.preventDefault(); onPasteImages(files); }
              } : undefined}
              onKeyDown={onTextareaKeyDownLocal}
            />
          </div>
          {/* Popover：portal+outside-click+Escape 自带（此前手搓 listbox 无 outside-click/方向键翻转） */}
          <MentionSuggestionPopover suggestions={mentionSuggestions} activeIndex={mentionIndex} onIndexChange={onMentionIndexChange} onPick={onMention} onDismiss={onDismissMentions} anchor={inputRef.current} />
          <SlashSkillPopover open={slashOpen} status={skills.status} suggestions={slashSuggestions} activeIndex={slashIndex} onIndexChange={setSlashIndex} onPick={pickSlashSkill} onDismiss={() => setSlashDismissed(true)} anchor={inputRef.current} />
        </PromptInputBody>
        <PromptInputFooter className="flex-wrap px-2 pb-1.5 pt-1">
          <div className="flex min-w-0 items-center gap-0.5">
            {models && models.length > 0 && onSwitchModel ? (
              <AgentModelPicker models={models} currentModel={currentModel} onSelect={onSwitchModel} disabled={locked} />
            ) : null}
            {onOpsAutoApproveChange ? <AgentPermissionMenu enabled={Boolean(opsAutoApprove)} onChange={onOpsAutoApproveChange} /> : null}
            <ComposerSelectorButton
              className="gap-1 px-1.5"
              aria-label={`Skills(${skillCount})`}
              title="打开技能库"
              disabled={locked}
              onClick={() => setSkillsOpen(true)}
              data-skills-button
            >
              <Sparkles className="size-3.5 shrink-0" />
              <span className="whitespace-nowrap">Skills({skillCount})</span>
            </ComposerSelectorButton>
            {attachableNode ? <PromptInputButton type="button" className="size-11 sm:size-8" tooltip={{ content: `引用选中节点「${attachableNode.label}」`, shortcut: "结构化上下文" }} onClick={onAddNodeAttachment} disabled={locked}><Magnet className="size-4" /></PromptInputButton> : null}
            <PromptInputButton type="button" className="size-11 sm:size-8" tooltip="重新发送上一条" onClick={onRetry} disabled={locked || !lastUserMessage}><RefreshCw className="size-4" /></PromptInputButton>
          </div>
          <div className="ml-auto flex items-center gap-0.5">
            <AgentContextMeter usedTokens={usedTokens} maxTokens={maxTokens} />
            <PromptInputSubmit
              status={status}
              onStop={onStop}
              disabled={!onStop && (attachmentsUploading || (!draft.trim() && mentions.length === 0 && (attachments?.length ?? 0) === 0) || locked)}
              className="size-11 rounded-full bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40 sm:size-7"
              aria-label={status === "streaming" && onStop ? "停止生成" : status === "streaming" ? "生成中" : status === "submitted" && onStop ? "停止本轮" : status === "submitted" ? "处理中" : "发送给 Agent"}
              title={onStop ? "停止本轮运行" : status === "streaming" ? "生成中，请等待本轮完成" : status === "submitted" ? "处理中，请稍候" : "发送给 Agent"}
              data-submit-button
            />
          </div>
        </PromptInputFooter>
      </PromptInput>
      <AgentSkillLibrary
        open={skillsOpen}
        onOpenChange={setSkillsOpen}
        selectedSkills={sessionSkills ?? []}
        onToggleSkill={(skill, selected) => { if (selected) onSelectSkill?.(skill.id, skill.name); else onRemoveSkill?.(skill.id); }}
        onQuickUse={onQuickUseSkill ? (skill) => { setSkillsOpen(false); onQuickUseSkill(skill.id, skill.name); } : undefined}
      />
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
