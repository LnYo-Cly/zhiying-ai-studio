"use client";

import { ArrowUp, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from "react";
import type { AgentSendAttachment, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { ComposerChip } from "@/components/canvas/composer-shell";
import { commandBarMentionQuery, filterCommandBarRefs, type CommandBarRefItem } from "./command-bar-refs";
import { CommandBarModelPicker } from "./command-bar-model-picker";

type DraftAttachment = { id: string; name: string; previewUrl: string; attachment: AgentSendAttachment | null };

/** 底部居中命令条（LibTV 签名元素）：画布的主输入面。
 *  提交即派发给工作区 Agent（同时展开右缘浮层展示进度）；+ 号打开节点创建菜单；
 *  有选中集时出删除钮（原底栏上下文动作迁移至此）。
 *  G1①：@ 唤起节点/资产引用选择器（chip 随提交走 §2.4 attachments），Ctrl+V 贴图入草稿附件。
 *  G1②：发送钮左侧模型档位钮（与 AgentPanel 同一 modelCatalog/handleSwitchModel）。 */
export function CanvasCommandBar({
  onOpenAdd,
  onSubmit,
  disabled,
  hasSelection,
  onDeleteSelected,
  refItems = [],
  onUploadDraft,
  models,
  currentModel,
  onSwitchModel,
}: {
  onOpenAdd: React.MouseEventHandler<HTMLButtonElement>;
  onSubmit: (text: string, attachments?: AgentSendAttachment[]) => void;
  disabled?: boolean;
  hasSelection?: boolean;
  onDeleteSelected?: () => void;
  /** @ 引用候选（画布节点/资产，经 attachRefTargets 标注）；缺省为空 = 不启用选择器。 */
  refItems?: CommandBarRefItem[];
  /** 粘贴图片 → 资产附件（懒上传，对齐 ChatCut 贴图入草稿）；缺省时贴图不入草稿。 */
  onUploadDraft?: (file: File) => Promise<AgentSendAttachment>;
  /** G1② 模型档位：与 AgentPanel 选择器同一份目录/同一切换函数；三者缺一不渲染。 */
  models?: ModelCatalogItem[];
  currentModel?: string;
  onSwitchModel?: (modelId: string) => void;
}) {
  const [text, setText] = useState("");
  const [refs, setRefs] = useState<CommandBarRefItem[]>([]);
  const [drafts, setDrafts] = useState<DraftAttachment[]>([]);
  const [mentionIndex, setMentionIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const draftSeq = useRef(0);
  const draftsRef = useRef(drafts);
  useEffect(() => { draftsRef.current = drafts; }, [drafts]);

  const mentionQuery = commandBarMentionQuery(text);
  const suggestions = useMemo(
    () => (mentionQuery === null ? [] : filterCommandBarRefs(refItems, mentionQuery)),
    [refItems, mentionQuery],
  );
  useEffect(() => { setMentionIndex(0); }, [mentionQuery, refItems]);
  useEffect(() => () => { for (const draft of draftsRef.current) URL.revokeObjectURL(draft.previewUrl); }, []);

  const uploading = drafts.some((draft) => !draft.attachment);

  function pickRef(item: CommandBarRefItem) {
    setRefs((current) => current.some((ref) => ref.id === item.id) ? current : [...current, item]);
    setText((current) => current.replace(/@([^\s@]*)$/u, ""));
    inputRef.current?.focus();
  }

  function removeDraft(id: string) {
    setDrafts((current) => {
      const found = current.find((draft) => draft.id === id);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return current.filter((draft) => draft.id !== id);
    });
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    if (!onUploadDraft) return;
    const files = [...(event.clipboardData?.items ?? [])]
      .map((item) => item.kind === "file" ? item.getAsFile() : null)
      .filter((file): file is File => Boolean(file && file.type.startsWith("image/")));
    if (!files.length) return;
    event.preventDefault();
    for (const file of files) {
      const id = `draft_${++draftSeq.current}`;
      const previewUrl = URL.createObjectURL(file);
      setDrafts((current) => [...current, { id, name: file.name || "粘贴图片", previewUrl, attachment: null }]);
      void onUploadDraft(file)
        .then((attachment) => setDrafts((current) => current.map((draft) => draft.id === id ? { ...draft, attachment } : draft)))
        .catch(() => removeDraft(id));
    }
  }

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const value = text.trim();
    // 无结构化附件的引用回落为 @label 文本前缀（AgentPanel mention→payload 同语义）。
    const mentionPrefix = refs.filter((ref) => !ref.attachment).map((ref) => `@${ref.label}`).join(" ");
    const payload = [mentionPrefix, value].filter(Boolean).join(" ").trim();
    const attachments = [...refs.map((ref) => ref.attachment), ...drafts.map((draft) => draft.attachment)]
      .filter((item): item is AgentSendAttachment => Boolean(item));
    if ((!payload && !attachments.length) || disabled || uploading) return;
    onSubmit(payload, attachments.length ? attachments : undefined);
    setText("");
    setRefs([]);
    for (const draft of drafts) URL.revokeObjectURL(draft.previewUrl);
    setDrafts([]);
  };

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // IME 组词按键不属于提交/导航（AgentPanel 同规则）。
    if (event.nativeEvent.isComposing) return;
    if (suggestions.length) {
      if (event.key === "ArrowDown") { event.preventDefault(); setMentionIndex((i) => (i + 1) % suggestions.length); return; }
      if (event.key === "ArrowUp") { event.preventDefault(); setMentionIndex((i) => (i - 1 + suggestions.length) % suggestions.length); return; }
      if (event.key === "Enter") { event.preventDefault(); pickRef(suggestions[Math.min(mentionIndex, suggestions.length - 1)]); return; }
      if (event.key === "Escape") { event.preventDefault(); setText((current) => current.replace(/@([^\s@]*)$/u, "")); return; }
    }
    if (event.key === "Backspace" && !text && refs.length) { event.preventDefault(); setRefs((current) => current.slice(0, -1)); return; }
    if (event.key === "Enter") { event.preventDefault(); submit(); }
  }

  return (
    <form
      onSubmit={submit}
      className="absolute bottom-5 left-1/2 z-30 flex w-[min(560px,calc(100%-6rem))] -translate-x-1/2 flex-col rounded-2xl border border-line-soft bg-surface-toolbar/90 p-1.5 shadow-pop backdrop-blur-xl max-xl:left-[276px] max-xl:right-[176px] max-xl:w-auto max-xl:translate-x-0 max-xl:max-w-[560px] max-sm:left-3 max-sm:right-3"
      data-canvas-command-bar
    >
      {refs.length > 0 || drafts.length > 0 ? (
        <div className="flex flex-wrap gap-1 px-1 pb-1" data-command-bar-chips>
          {refs.map((ref) => <ComposerChip key={ref.id} label={ref.label} kind={ref.kind} onRemove={() => setRefs((current) => current.filter((item) => item.id !== ref.id))} />)}
          {drafts.map((draft) => (
            <span key={draft.id} className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-ink/5 py-0.5 pl-0.5 pr-0.5 text-[11px] font-semibold text-ink" data-command-bar-draft>
              <img src={draft.previewUrl} alt="" className="size-5 rounded-full object-cover" />
              <span className="max-w-28 truncate">{draft.attachment ? draft.name : `${draft.name}…`}</span>
              <button type="button" className="grid size-5 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink" onClick={() => removeDraft(draft.id)} aria-label={`移除 ${draft.name}`}><X className="size-3" aria-hidden="true" /></button>
            </span>
          ))}
        </div>
      ) : null}
      <div className="flex items-center gap-1.5 pl-0.5">
        <button
          type="button"
          onClick={onOpenAdd}
          aria-label="添加节点"
          title="添加节点"
          className="grid size-8 shrink-0 place-items-center rounded-xl text-ink-muted transition hover:bg-surface-hover hover:text-ink"
        >
          <Plus className="size-4" />
        </button>
        <input
          ref={inputRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder="描述你想要的画面、镜头或改动，交给 Agent…"
          aria-label="画布命令输入"
          role="combobox"
          aria-expanded={suggestions.length > 0}
          aria-controls="command-bar-ref-listbox"
          aria-activedescendant={suggestions.length > 0 ? `command-bar-ref-${mentionIndex}` : undefined}
          className="min-w-0 flex-1 rounded-lg bg-transparent px-1 text-[13px] text-ink outline-none placeholder:text-ink-floor focus-visible:ring-1 focus-visible:ring-accent-info/50"
        />
        {hasSelection && onDeleteSelected ? (
          <button
            type="button"
            onClick={onDeleteSelected}
            aria-label="删除选中"
            title="删除选中 Delete"
            className="grid size-8 shrink-0 place-items-center rounded-xl text-ink-muted transition hover:bg-surface-hover hover:text-accent-danger"
          >
            <Trash2 className="size-4" />
          </button>
        ) : null}
        {models && models.length > 0 && onSwitchModel && currentModel ? (
          <CommandBarModelPicker models={models} currentModel={currentModel} onSwitchModel={onSwitchModel} />
        ) : null}
        <button
          type="submit"
          disabled={disabled || uploading || (!text.trim() && !refs.length && !drafts.length)}
          aria-label="发送给 Agent"
          title="发送给 Agent"
          className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground transition hover:opacity-90 disabled:opacity-30"
        >
          <ArrowUp className="size-4" />
        </button>
      </div>
      {suggestions.length > 0 ? (
        <div
          id="command-bar-ref-listbox"
          role="listbox"
          aria-label="引用建议"
          className="absolute bottom-[calc(100%+10px)] left-0 right-0 z-40 overflow-hidden rounded-xl border border-line-soft bg-surface-popover p-1 shadow-pop"
        >
          {suggestions.map((item, index) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={index === mentionIndex}
              id={`command-bar-ref-${index}`}
              onMouseEnter={() => setMentionIndex(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pickRef(item)}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition ${index === mentionIndex ? "bg-surface-card text-ink" : "text-ink-soft hover:bg-surface-card"}`}
            >
              <span className="truncate">@{item.label}</span>
              <span className="shrink-0 text-[10px] text-ink-floor">{item.kind}</span>
            </button>
          ))}
        </div>
      ) : null}
    </form>
  );
}
