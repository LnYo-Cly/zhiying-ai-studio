"use client";

// Agent 面板输入区（对齐影策截图）：圆角输入面 + 顶部拖高手柄 + 紧凑工具栏
// [模型 · 盾权限 · Skills(n)] | [上下文环 · 引用节点 · 发送/停止]。
// @引用/附件/Skill 全部是 TipTap doc 里的行内 token（与文字同一条编辑流、整体选中/删除），
// 不再渲染在输入区上方；`/`、`、` 唤起技能快捷选择；发送/停止走真实 run 状态。

import { Magnet, Sparkles } from "lucide-react";
import { EditorContent } from "@tiptap/react";
import type { EditorView } from "@tiptap/pm/view";
import { useEffect, useMemo, useState } from "react";
import type { DragEvent, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react";
import type { ChatStatus } from "ai";
import { PromptInput, PromptInputBody, PromptInputButton, PromptInputFooter, PromptInputSubmit } from "@/components/ai-elements/prompt-input";
import { ComposerSelectorButton } from "@/components/canvas/composer-shell";
import type { AgentMentionItem, AgentPanelPrefill } from "./agent-panel-types";
import type { AgentPermissionMode, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { AgentUsageTotals } from "@/lib/zhiying/agent-usage";
import { AgentContextMeter } from "./agent-context-meter";
import { ModelPicker } from "../model-picker/model-picker";
import { AgentPermissionMenu } from "./agent-permission-menu";
import { AgentThinkingLevelPicker } from "./agent-thinking-level-picker";
import { AgentSkillLibrary } from "./agent-skill-library";
import { usePortalSkills } from "./agent-portal-skills";
import { SlashSkillPopover } from "./agent-composer-suggestions";
import {
  attachmentToken,
  buildAgentDraftHtml,
  collectDocTokens,
  deleteTailSlashQuery,
  insertTokensAtEnd,
  mentionToken,
  resolveAttachmentLabel,
} from "./agent-composer-tokens";
import { useAgentComposerEditor, type AgentComposerHandle } from "./use-agent-composer-editor";
import type { PortalSkill } from "./agent-skill-cards";

const HEIGHT_MIN = 60;
const HEIGHT_MAX = 240;
// 卡片默认总高约 166px（参考截图输入面）：正文区 + 底栏（约 42px）。
const HEIGHT_DEFAULT = 124;
// 句尾 `/词` 或 `、词`（词边界触发）：与 @ mention 触发正交，@内 `、` 不误判。
const SLASH_PATTERN = /(?:^|\s)[/、]([^\s/、]*)$/;

export type AgentComposerProps = {
  /** doc 句柄：面板经此 snapshot/addTokens/resetDraft/focus（替代受控 draft+mentions）。 */
  composerRef?: RefObject<AgentComposerHandle | null>;
  /** 测试种子：初始草稿纯文本（之后 doc 自管）。 */
  initialDraft?: string;
  contextTitle?: string | null;
  status?: ChatStatus;
  /** 锁定原因提示（问卷/待审批/异步等待/忙碌），输入区禁用期间展示。 */
  lockedHint?: string | null;
  /** @ 建议数据源（画布节点 + 个人素材）。 */
  mentionItems?: AgentMentionItem[];
  /** 外部预置 mention（跟随节点 / 多选添加到Chat）：数组引用变化时合并去重。 */
  presetMentions?: AgentMentionItem[];
  /** 一次性草稿 + 结构化上下文（画布节点 Composer 提交注入）。 */
  prefill?: AgentPanelPrefill | null;
  attachableNode?: { id: string; label: string } | null;
  onSubmit: () => void;
  onDrop: (event: DragEvent<HTMLFormElement>) => void;
  onInputEscape?: () => void;
  /** Ctrl+V 贴图 → 项目资产附件（宿主已校验 projectId 可上传时才会传入）。 */
  onPasteImages?: (files: File[]) => void;
  /** 贴图上传在途：期间禁止提交。 */
  attachmentsUploading?: boolean;
  /** 会话绑定 Skill（doc 里的 skill token 是它的行内投影）。 */
  sessionSkills?: Array<{ id: string; name: string }>;
  /** 选择（绑定）技能：只更新会话 chips，发送时才随请求提交 skill ids。 */
  onSelectSkill?: (skillId: string, name: string) => void;
  onRemoveSkill?: (skillId: string) => void;
  models?: ModelCatalogItem[];
  currentModel?: string;
  onSwitchModel?: (modelId: string) => void;
  /** 上次请求服务端报告的输入 token（非预测、非计费）。 */
  usedTokens?: number | null;
  /** 本会话累计用量（Y3-PR1，上下文环旁展示）。 */
  sessionUsage?: AgentUsageTotals | null;
  /** 有可取消目标（liveRun.runId 或 pendingAsync.runId）时传入；点击停止=取消该 run。 */
  onStop?: () => void;
  /** 会话级权限模式（只读 / 请求审批 / 自动执行）。 */
  permissionMode?: AgentPermissionMode;
  onPermissionModeChange?: (mode: AgentPermissionMode) => void;
  /** LibTV1.5 导演分身条插槽（AgentPanel 注入；composer 不认识人格语义）。 */
  directorBar?: ReactNode;
  /** 运行中仍可输入并提交（宿主负责排队）；模型/权限/技能库照旧锁定。 */
  queueable?: boolean;
};

export function AgentPanelComposer({
  composerRef, initialDraft, contextTitle, status, lockedHint, mentionItems = [], presetMentions, prefill, attachableNode,
  onSubmit, onDrop, onInputEscape, onPasteImages, attachmentsUploading,
  sessionSkills, onSelectSkill, onRemoveSkill, models, currentModel, onSwitchModel, usedTokens, sessionUsage, onStop,
  permissionMode, onPermissionModeChange, directorBar, queueable = false,
}: AgentComposerProps) {
  const currentModelItem = models?.find((model) => model.id === currentModel);
  const maxTokens = currentModelItem?.contextWindowTokens ?? null;
  const locked = status === "submitted" || status === "streaming";
  // 输入区自身的锁：可排队时运行中照常编辑与提交。
  const inputLocked = locked && !queueable;
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [inputHeight, setInputHeight] = useState(HEIGHT_DEFAULT);
  const skills = usePortalSkills();
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);

  const { editor, docState } = useAgentComposerEditor({
    composerRef,
    initialDraft,
    locked: inputLocked,
    mentionItems,
    sessionSkills,
    onRemoveSkill,
    onKeyDown: (view, event) => onEditorKeyDown(view, event),
    onPasteImages,
    onSuggestOpenChange: setSuggestOpen,
  });

  // `/词`、`、词` 尾部触发技能快捷建议；与 @ 建议弹层互斥。
  const slashQuery = inputLocked || suggestOpen ? null : docState.text.match(SLASH_PATTERN)?.[1] ?? null;
  const slashSuggestions = useMemo(() => {
    if (slashQuery === null) return [];
    const query = slashQuery.toLowerCase();
    return skills.skills.filter((skill) => skill.available !== false
      && (skill.name.toLowerCase().includes(query) || (skill.description ?? "").toLowerCase().includes(query))).slice(0, 6);
  }, [slashQuery, skills.skills]);
  const slashOpen = slashQuery !== null && !slashDismissed;
  useEffect(() => { if (slashOpen) skills.ensureLoaded(); }, [slashOpen, skills]);
  useEffect(() => { setSlashIndex(0); setSlashDismissed(false); }, [slashQuery]);

  // combobox 角色的 aria-expanded：任一建议层打开即 true。
  useEffect(() => {
    editor?.view.dom.setAttribute("aria-expanded", String(suggestOpen || slashOpen));
  }, [editor, suggestOpen, slashOpen]);

  // 外部预置 mention → doc 行内 token（同 id 去重）。
  useEffect(() => {
    if (!editor || !presetMentions?.length) return;
    insertTokensAtEnd(editor, presetMentions.map(mentionToken));
  }, [editor, presetMentions]);

  // 一次性 prefill：重建 doc（保留 skill token），随后聚焦。
  const prefillTokenId = prefill?.token ?? 0;
  const prefillText = prefill?.text ?? "";
  const prefillAttachments = prefill?.attachments;
  useEffect(() => {
    if (!editor || !prefillTokenId) return;
    const skills = collectDocTokens(editor).filter((token) => token.role === "skill");
    const tokens = (prefillAttachments ?? []).map((attachment) =>
      attachmentToken(attachment, resolveAttachmentLabel(attachment, mentionItems, attachableNode)));
    editor.commands.setContent(buildAgentDraftHtml(prefillText, [...skills, ...tokens]));
    editor.commands.focus("end");
  }, [editor, prefillTokenId, prefillText, prefillAttachments]);

  function pickSlashSkill(skill: PortalSkill) {
    if (editor) deleteTailSlashQuery(editor);
    onSelectSkill?.(skill.id, skill.name);
    editor?.commands.focus("end");
  }

  function onEditorKeyDown(view: EditorView, event: KeyboardEvent): boolean {
    if (inputLocked) return false;
    // 斜杠技能建议打开期间接管 ↑↓/Enter/Esc（与 @ 建议同一手势集）。
    if (slashOpen && slashSuggestions.length) {
      if (event.key === "ArrowDown") { event.preventDefault(); setSlashIndex((i) => (i + 1) % slashSuggestions.length); return true; }
      if (event.key === "ArrowUp") { event.preventDefault(); setSlashIndex((i) => (i - 1 + slashSuggestions.length) % slashSuggestions.length); return true; }
      if (event.key === "Enter") { event.preventDefault(); pickSlashSkill(slashSuggestions[Math.min(slashIndex, slashSuggestions.length - 1)]); return true; }
      if (event.key === "Escape") { event.preventDefault(); dismissSlash(); return true; }
    } else if (slashOpen && event.key === "Escape") {
      event.preventDefault(); dismissSlash(); return true;
    }
    // @ 建议弹层的 Escape 已被 suggestion 插件消费（不会走到这里）。
    if (event.key === "Escape" && onInputEscape && !suggestOpen) { event.preventDefault(); onInputEscape(); return true; }
    // editorProps.handleKeyDown 先于插件跑：@ 弹层打开时把 Enter 让给建议列表选中，
    // 否则会一边提交一边留 @query 文本（Enter 提交必须在弹层关闭路径上才成立）。
    if (event.key === "Enter" && !event.shiftKey && !suggestOpen) {
      event.preventDefault();
      const form = view.dom.closest("form");
      const submitButton = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (!submitButton?.disabled) form?.requestSubmit();
      return true;
    }
    return false;
  }

  function dismissSlash() {
    if (editor) deleteTailSlashQuery(editor);
    setSlashDismissed(true);
  }

  function addNodeAttachment() {
    if (!editor || !attachableNode) return;
    insertTokensAtEnd(editor, [attachmentToken({ kind: "node", nodeId: attachableNode.id }, attachableNode.label)]);
    editor.commands.focus("end");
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

  function onHandleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 60 : 12;
    const next = event.key === "ArrowUp" ? inputHeight + step : event.key === "ArrowDown" ? inputHeight - step : null;
    if (next === null) return;
    event.preventDefault();
    // 画布快捷键监听挂在 window：手柄处理的 ↑↓ 必须止住冒泡，否则会同时微移选中画布节点。
    event.stopPropagation();
    setInputHeight(Math.min(HEIGHT_MAX, Math.max(HEIGHT_MIN, next)));
  }

  const skillCount = sessionSkills?.length ?? 0;
  const placeholder = locked && queueable
    ? "Agent 运行中：回车把消息排队，本轮结束后自动发送"
    : locked
    ? (lockedHint ?? (status === "streaming" ? "生成中…" : "处理中…"))
    : contextTitle
      ? `围绕「${contextTitle}」告诉 Agent 下一步…`
      : "输入操作指导；@ 引用画布节点/资产，/ 或 、 选择 Skills";
  return (
    <div className="relative shrink-0 p-2" onDragOver={(event) => event.preventDefault()}>
      {/* 导演分身条：移出主输入卡，作为相邻辅助行保留能力。 */}
      {directorBar}
      <PromptInput
        className="rounded-[24px] border-line-soft bg-surface-input dark:border-line-soft dark:bg-surface-input has-disabled:bg-surface-input dark:has-disabled:bg-surface-input has-[[data-slot=input-group-control]:focus-visible]:border-line-strong has-[[data-slot=input-group-control]:focus-visible]:ring-0"
        onSubmit={() => { if (!inputLocked) onSubmit(); }}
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
        <PromptInputBody>
          <div className="relative w-full overflow-y-auto" style={{ height: inputHeight }} data-composer-scroll>
            {docState.isEmpty ? (
              <p aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-[14px] leading-[25.2px] text-ink-muted">
                {placeholder}
              </p>
            ) : null}
            {editor ? (
              <EditorContent
                editor={editor}
                className="min-h-full px-3 pt-3 text-[14px] leading-[25.2px] text-ink"
              />
            ) : null}
          </div>
          {/* 技能快捷弹层：anchor 到编辑器本体；@ 建议层由 TipTap suggestion 插件渲染（createSuggestionList）。 */}
          <SlashSkillPopover open={slashOpen} status={skills.status} suggestions={slashSuggestions} activeIndex={slashIndex} onIndexChange={setSlashIndex} onPick={pickSlashSkill} onDismiss={() => setSlashDismissed(true)} anchor={editor?.view.dom ?? null} />
        </PromptInputBody>
        <PromptInputFooter className="flex-nowrap px-2 pb-1.5 pt-1">
          <div className="flex min-w-0 flex-1 items-center gap-0.5">
            {models && models.length > 0 && onSwitchModel ? (
              <ModelPicker models={models} currentModel={currentModel} onSelect={onSwitchModel} disabled={locked} />
            ) : null}
            <AgentThinkingLevelPicker model={currentModelItem} disabled={locked} />
            {onPermissionModeChange ? <AgentPermissionMenu mode={permissionMode ?? "request_approval"} onChange={onPermissionModeChange} disabled={locked} /> : null}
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
            {attachableNode ? <PromptInputButton type="button" className="size-11 sm:size-8" tooltip={{ content: `引用选中节点「${attachableNode.label}」`, shortcut: "结构化上下文" }} onClick={addNodeAttachment} disabled={inputLocked}><Magnet className="size-4" /></PromptInputButton> : null}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <AgentContextMeter usedTokens={usedTokens} maxTokens={maxTokens} usage={sessionUsage} />
            <PromptInputSubmit
              status={status}
              onStop={onStop}
              disabled={!onStop && (attachmentsUploading || !docState.hasContent || inputLocked)}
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
      />
    </div>
  );
}
