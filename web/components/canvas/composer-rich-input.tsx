"use client";

import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import Placeholder from "@tiptap/extension-placeholder";
import { Mention } from "@tiptap/extension-mention";
import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { mentionChipClass, type ComposerMentionItem } from "./composer-mention-extension";
import { ComposerSuggestionList, type SuggestionListRef, type SuggestionItem } from "./composer-suggestion-list";
import { applyAutolinkAll, applyAutolinkAtCursor, autolinkHintAtCursor, collectAutolinkTargets, type ComposerAutolinkHint } from "./composer-autolink";
import { autolinkTokenLabel, type AutolinkReference } from "@/lib/zhiying/autolink";
import { createRoot } from "react-dom/client";
import { ComposerInputArea } from "./composer-shell";

export type { ComposerMentionItem };

/**
 * 真 A+B Composer 输入（TipTap 富文本）：
 * - A：@token 内嵌 prompt（模型可见，作为整体选中/删除）
 * - B：上方 chip 卡片同步管理（X 一键移除/类型色）
 * 单一事实源 = TipTap 文档的 Mention 节点；chip 栏是派生视图。
 */

type MentionAttrs = { id: string; label: string; kind: string; nodeId?: string; assetId?: string };

/** TipTap suggestion React 渲染器（手动 root，不依赖 ReactRenderer 包）。 */
function createSuggestionList(
  items: SuggestionItem[],
  command: (item: SuggestionItem) => void,
  clientRect: (() => { left: number; top: number; bottom: number } | null) | null,
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const ref = { current: null as SuggestionListRef | null };
  const rect = clientRect?.() ?? null;
  const style = rect ? { left: `${Math.min(rect.left, window.innerWidth - 216)}px`, top: `${Math.min(rect.bottom + 6, window.innerHeight - 260)}px` } : undefined;
  root.render(
    <ComposerSuggestionList
      ref={{ get current() { return ref.current; }, set current(v: SuggestionListRef | null) { ref.current = v; } } as never}
      items={items}
      command={command}
      style={style}
    />,
  );
  return { ref, destroy: () => { root.unmount(); container.remove(); } };
}

export function ComposerRichInput({
  initialPrompt = "",
  placeholder,
  mentionItems,
  autolinkItems,
  onPromptChange,
  onSubmit,
  onPickMention,
  expanded = false,
  autoFocus = false,
  ariaLabel = "Composer 提示词",
  className,
}: {
  initialPrompt?: string;
  placeholder: string;
  mentionItems: ComposerMentionItem[];
  /** 已连接引用候选（AutoLink 只解析这些；区别于 @ 建议的全量 items）。 */
  autolinkItems?: AutolinkReference[];
  onPromptChange: (text: string) => void;
  onSubmit: () => void;
  onPickMention?: (item: ComposerMentionItem) => void;
  expanded?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const editorRef = useRef<Editor | null>(null);
  const autolinkRef = useRef(autolinkItems);
  autolinkRef.current = autolinkItems;
  const [chips, setChips] = useState<(MentionAttrs & { pos: number })[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [autolinkHint, setAutolinkHint] = useState<ComposerAutolinkHint | null>(null);
  const [autolinkCount, setAutolinkCount] = useState(0);

  const refreshAutolink = useCallback((ed: Editor) => {
    const refs = autolinkRef.current;
    if (!refs?.length) {
      setAutolinkHint(null);
      setAutolinkCount(0);
      return;
    }
    setAutolinkHint(autolinkHintAtCursor(ed, refs));
    setAutolinkCount(collectAutolinkTargets(ed, refs).length);
  }, []);

  const editor = useEditor({
    // SSR/首帧水合安全：不立即同步渲染 ProseMirror DOM，消除 immediatelyRender 警告。
    immediatelyRender: false,
    extensions: [
      Document,
      Paragraph,
      Text,
      Placeholder.configure({ placeholder, showOnlyWhenEditable: true }),
      Mention.configure({
        HTMLAttributes: { class: "composer-mention" },
        renderText: ({ node }) => `@${node.attrs.label ?? node.attrs.id}`,
        suggestion: {
          char: "@",
          // 中文提示词后直接跟 @ 也要触发（默认仅空格/行首，对中文输入不友好）。
          allowedPrefixes: null,
          items: ({ query }: { query: string }) => {
            const q = query.toLowerCase();
            return mentionItems
              .filter((item) => item.label.toLowerCase().includes(q) || item.kind.toLowerCase().includes(q))
              .slice(0, 8) as unknown as SuggestionItem[];
          },
          command: ({ editor: ed, range, props }: { editor: any; range: any; props: any }) => {
            ed.chain().focus().deleteRange(range as never).insertContent({ type: "mention", attrs: props }).run();
            onPickMention?.(props as ComposerMentionItem);
          },
          render: () => {
            let component: { ref: { current: SuggestionListRef | null }; destroy: () => void } | null = null;
            type RenderProps = { items: SuggestionItem[]; command: (item: SuggestionItem) => void; clientRect?: () => DOMRect | null };
            return {
              onStart: (props: RenderProps) => {
                component = createSuggestionList(props.items, props.command, props.clientRect ?? null);
                setSuggestOpen(true);
              },
              onUpdate: (props: RenderProps) => {
                if (component) component.destroy();
                component = createSuggestionList(props.items, props.command, props.clientRect ?? null);
              },
              onKeyDown: (props: { event: KeyboardEvent }) => {
                if (props.event.key === "Escape") { setSuggestOpen(false); return true; }
                return component?.ref.current?.onKeyDown(props) ?? false;
              },
              onExit: () => {
                component?.destroy();
                component = null;
                setSuggestOpen(false);
              },
              // tiptap SuggestionProps 与上面的窄签名兼容（items/command/clientRect 同构），
              // 用 any 桥接避免引 @tiptap/suggestion 类型包。
            } as never;
          },
        },
      }),
    ],
    content: initialPrompt ? `<p>${initialPrompt.replace(/</g, "&lt;")}</p>` : "<p></p>",
    editorProps: {
      attributes: {
        "aria-label": ariaLabel,
        class: "composer-rich-editor outline-none",
      },
      handleKeyDown: (_view, event) => {
        if ((event as unknown as { isComposing: boolean }).isComposing) return false;
        if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
          event.preventDefault();
          onSubmit();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      onPromptChange(ed.getText());
      syncChips(ed);
      refreshAutolink(ed);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      refreshAutolink(ed);
    },
    onCreate: ({ editor: ed }) => {
      editorRef.current = ed;
      syncChips(ed);
      refreshAutolink(ed);
    },
  });

  const syncChips = useCallback((ed: Editor) => {
    const found: (MentionAttrs & { pos: number })[] = [];
    ed.state.doc.descendants((node, pos) => {
      if (node.type.name === "mention") {
        found.push({ ...node.attrs as MentionAttrs, pos });
      }
    });
    setChips(found);
  }, []);

  useEffect(() => {
    if (autoFocus && editor) {
      editor.commands.focus("end");
    }
  }, [autoFocus, editor]);

  const applyHint = () => {
    const ed = editorRef.current;
    if (!ed || !autolinkHint) return;
    applyAutolinkAtCursor(ed, autolinkHint);
  };

  const applyAll = () => {
    const ed = editorRef.current;
    const refs = autolinkRef.current;
    if (!ed || !refs?.length) return;
    applyAutolinkAll(ed, refs);
  };

  const removeChip = useCallback((pos: number) => {
    const ed = editorRef.current;
    if (!ed) return;
    const node = ed.state.doc.nodeAt(pos);
    if (!node) return;
    ed.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).run();
  }, []);

  if (!editor) return null;

  return (
    <div className={className} data-composer-text-input>
    <ComposerInputArea
      placeholder={placeholder}
      showPlaceholder={editor.isEmpty && chips.length === 0}
      className={expanded ? "min-h-0 flex-1" : "min-h-[44px]"}
    >
      {/* B：chip 栏（派生视图，X 删 = 删 doc 里的 Mention 节点） */}
      {chips.length > 0 ? (
        <div className="mb-1.5 flex flex-wrap gap-1" data-composer-chips>
          {chips.map((chip) => (
            <span
              key={`${chip.pos}_${chip.id}`}
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-bold ${mentionChipClass(chip.kind)}`}
            >
              {chip.label}
              <button
                type="button"
                className="grid size-4 place-items-center opacity-60 hover:opacity-100"
                onClick={() => removeChip(chip.pos)}
                aria-label={`移除 ${chip.label}`}
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {/* AutoLink 提示条：光标处别名 → 单条转换；存在命中 → 一键全文引用 */}
      {autolinkHint || autolinkCount > 0 ? (
        <div className="mb-1 flex items-center gap-1.5" data-autolink-hint>
          {autolinkHint ? (
            <button
              type="button"
              className="rounded-full border border-accent-info/40 bg-accent-info/10 px-2 py-0.5 text-xs text-accent-info hover:bg-accent-info/20"
              onClick={applyHint}
            >
              {autolinkHint.hit.matched} → @{autolinkTokenLabel(autolinkHint.hit.reference)}
            </button>
          ) : null}
          {autolinkCount > 0 ? (
            <button
              type="button"
              className="rounded-full border border-line bg-surface-card px-2 py-0.5 text-xs text-ink-muted hover:text-ink"
              onClick={applyAll}
            >
              一键引用（{autolinkCount}）
            </button>
          ) : null}
        </div>
      ) : null}

      {/* A：TipTap 编辑器（@token 内嵌，整体选中/删除） */}
      <div
        className="min-h-0 flex-1 overflow-y-auto text-[14px] leading-[25.2px] text-ink"
        data-composer-rich-editor data-suggest-open={suggestOpen}
        style={{ maxHeight: expanded ? undefined : "min(45vh, 15rem)" }}
      >
        <EditorContent editor={editor} />
      </div>

      <style>{`
        .composer-rich-editor .tiptap { outline: none; min-height: 25.2px; }
        .composer-rich-editor .tiptap p { margin: 0; }
        .composer-rich-editor .tiptap p.is-editor-empty:first-child::before {
          content: attr(data-placeholder);
          color: var(--ik-muted);
          float: left;
          height: 0;
          pointer-events: none;
        }
        /* A：内嵌 @token 样式（整体块，不可折断）——胶囊 + 类型色淡底 + 呼吸边 */
        .composer-mention {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          border-radius: 999px;
          padding: 1px 8px 1px 6px;
          font-weight: 600;
          font-size: 0.95em;
          white-space: nowrap;
          border: 1px solid color-mix(in srgb, var(--ac-info) 35%, transparent);
          background: var(--ac-info-tint);
          color: var(--ac-info);
          line-height: 1.4;
        }
        .composer-mention::before {
          content: "@";
          font-weight: 800;
          opacity: 0.75;
        }
        .composer-mention:hover { background: color-mix(in srgb, var(--ac-info) 20%, transparent); }
      `}</style>
    </ComposerInputArea>
    </div>
  );
}
