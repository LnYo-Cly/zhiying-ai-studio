"use client";

import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import Placeholder from "@tiptap/extension-placeholder";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  buildComposerInitialHtml,
  ComposerMention,
  syncComposerEdgeTokens,
  type ComposerEdgeToken,
  type ComposerMentionItem,
} from "./composer-mention-extension";
import { ComposerAutolinkBar, createSuggestionList } from "./composer-rich-input-chrome";
import type { SuggestionItem } from "./composer-suggestion-list";
import { applyAutolinkAll, applyAutolinkAtCursor, autolinkHintAtCursor, collectAutolinkTargets, type ComposerAutolinkHint } from "./composer-autolink";
import type { AutolinkReference } from "@/lib/zhiying/autolink";
import { ComposerInputArea } from "./composer-shell";

export type { ComposerMentionItem };

/**
 * Composer 富文本输入（TipTap）：
 * - @token 内嵌 prompt（模型可见，atom 整体选中/Backspace 整块删除）
 * - 边管理走引用卡（ComposerReferenceCards），不另设 chip 栏（三处同义属冗余，已删）
 * 单一事实源 = TipTap 文档的 Mention 节点。
 * I 引用语法：入边 ↔ @token 由 edgeTokens + syncComposerEdgeTokens 维护。
 */

export function ComposerRichInput({
  initialPrompt = "",
  placeholder,
  mentionItems,
  autolinkItems,
  edgeTokens,
  externalPrompt,
  externalSyncVersion = 0,
  onPromptChange,
  onSubmit,
  onPickMention,
  onTokenClick,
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
  /** I 引用语法：在档入边的 @token 清单（缺则补插、删则标失效）。 */
  edgeTokens?: ComposerEdgeToken[];
  /** 程序化写入口（工具/翻译/优化/@素材）同步的提示词；普通键入不传。 */
  externalPrompt?: string;
  /** 每次程序化写入递增；普通用户输入绝不递增。 */
  externalSyncVersion?: number;
  onPromptChange: (text: string) => void;
  onSubmit: () => void;
  onPickMention?: (item: ComposerMentionItem) => void;
  /** 点击行内 token → 高亮上游节点与边。 */
  onTokenClick?: (token: { edgeId?: string; nodeId?: string }) => void;
  expanded?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const editorRef = useRef<Editor | null>(null);
  const autolinkRef = useRef(autolinkItems);
  autolinkRef.current = autolinkItems;
  const edgeTokensRef = useRef(edgeTokens ?? []);
  edgeTokensRef.current = edgeTokens ?? [];
  const externalSyncVersionRef = useRef(externalSyncVersion);
  const onTokenClickRef = useRef(onTokenClick);
  onTokenClickRef.current = onTokenClick;
  // @ 选中回调存 ref：useEditor 只建一次编辑器，suggestion 的 command 闭包会冻结首帧回调
  // （此前连续选「画幅·4:3」「清晰度·1K」时，第二次用挂载时旧参数覆盖第一次，参数又被打回）。
  const onPickMentionRef = useRef(onPickMention);
  onPickMentionRef.current = onPickMention;
  // @ 候选同样存 ref：参数摘要要跟当前设置（画幅/清晰度…）同步，suggestion.items 闭包只建一次。
  const mentionItemsRef = useRef(mentionItems);
  mentionItemsRef.current = mentionItems;
  const edgeTokensKey = useMemo(() => (edgeTokens ?? []).map((token) => `${token.edgeId}:${token.label}`).join(","), [edgeTokens]);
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
    extensions: [
      Document,
      Paragraph,
      Text,
      Placeholder.configure({ placeholder, showOnlyWhenEditable: true }),
      ComposerMention.configure({
        HTMLAttributes: { class: "composer-mention" },
        renderText: ({ node }) => `@${node.attrs.label ?? node.attrs.id}`,
        suggestion: {
          char: "@",
          // 中文提示词后直接跟 @ 也要触发（默认仅空格/行首，对中文输入不友好）。
          allowedPrefixes: null,
          // 过滤交给面板（搜索/分组是全量候选上的能力），这里只给全量。
          items: () => mentionItemsRef.current as SuggestionItem[],
          command: ({ editor: ed, range, props }: { editor: any; range: any; props: any }) => {
            ed.chain().focus().deleteRange(range as never).insertContent({ type: "mention", attrs: props }).run();
            onPickMentionRef.current?.(props as ComposerMentionItem);
          },
          render: () => {
            let component: ReturnType<typeof createSuggestionList> | null = null;
            type RenderProps = {
              items: SuggestionItem[];
              command: (item: SuggestionItem) => void;
              clientRect?: () => DOMRect | null;
              query: string;
              range: { from: number; to: number };
              editor: Editor;
            };
            return {
              onStart: (props: RenderProps) => {
                component = createSuggestionList({
                  items: props.items,
                  command: props.command,
                  clientRect: props.clientRect ?? null,
                  query: props.query,
                });
                setSuggestOpen(true);
              },
              onUpdate: (props: RenderProps) => {
                // command 闭包持有当次 plugin state.range，每次 onUpdate 都要换新，
                // 否则选中时 deleteRange 只删到 onStart 时刻的 @（query 字符残留）。
                component?.update({
                  items: props.items,
                  command: props.command,
                  clientRect: props.clientRect ?? null,
                  query: props.query,
                });
              },
              onKeyDown: (props: { event: KeyboardEvent }) => {
                // IME 组词期间的方向键/回车归输入法；Esc 由 suggestion 插件自持退出。
                if (props.event.isComposing || props.event.keyCode === 229) return false;
                return component?.ref.current?.onKeyDown(props) ?? false;
              },
              onExit: () => {
                component?.destroy();
                component = null;
                setSuggestOpen(false);
              },
              // tiptap SuggestionProps 与上面的窄签名兼容（items/command/clientRect/query/range 同构），
              // 用 any 桥接避免引 @tiptap/suggestion 类型包。
            } as never;
          },
        },
      }),
    ],
    content: buildComposerInitialHtml(initialPrompt, edgeTokensRef.current),
    editorProps: {
      attributes: {
        "aria-label": ariaLabel,
        class: "composer-rich-editor outline-none",
      },
      handleDOMEvents: {
        click: (_view, event) => {
          const element = (event.target as HTMLElement | null)?.closest?.(".composer-mention");
          if (!(element instanceof HTMLElement)) return false;
          onTokenClickRef.current?.({
            edgeId: element.dataset.edgeId || undefined,
            nodeId: element.dataset.nodeId || undefined,
          });
          return false;
        },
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
      refreshAutolink(ed);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      refreshAutolink(ed);
    },
    onCreate: ({ editor: ed }) => {
      editorRef.current = ed;
      refreshAutolink(ed);
    },
  });

  useEffect(() => {
    if (autoFocus && editor) {
      editor.commands.focus("end");
    }
  }, [autoFocus, editor]);

  // I 引用语法：入边增删 → 行内 token 补插/标失效。只碰 Mention 节点，不改用户文字。
  // 用 useEditor 返回的 editor（onCreate 的 ref 赋值晚于首批 effect，不可依赖）。
  useEffect(() => {
    if (!editor || !edgeTokens) return;
    syncComposerEdgeTokens(editor, edgeTokens);
  }, [edgeTokens, edgeTokensKey, editor]);

  // 同节点程序化写入（工具/翻译/优化/@素材）只在显式版次递增时重播；
  // 普通键入不递增，避免受控回灌重置光标与中文 IME 组词。
  useEffect(() => {
    if (externalSyncVersion === externalSyncVersionRef.current) return;
    externalSyncVersionRef.current = externalSyncVersion;
    if (!editor) return;
    const target = externalPrompt ?? "";
    if (editor.getText() !== target) {
      editor.commands.setContent(buildComposerInitialHtml(target, edgeTokensRef.current), { emitUpdate: false });
    }
    if (edgeTokensRef.current.length) syncComposerEdgeTokens(editor, edgeTokensRef.current);
  }, [editor, externalPrompt, externalSyncVersion]);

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

  if (!editor) return null;

  return (
    <div className={className} data-composer-text-input>
    <ComposerInputArea
      placeholder={placeholder}
      showPlaceholder={editor.isEmpty}
      className={expanded ? "min-h-0 flex-1" : "min-h-[80px]"}
    >
      {/* AutoLink 提示条：光标处别名 → 单条转换；存在命中 → 一键全文引用 */}
      <ComposerAutolinkBar hint={autolinkHint} count={autolinkCount} onApplyHint={applyHint} onApplyAll={applyAll} />

      {/* TipTap 编辑器（@token 内嵌，整体选中/删除）；样式与 Agent 输入区共用 globals.css 的 .composer-rich-editor/.composer-mention 规则 */}
      <div
        className="min-h-0 flex-1 overflow-y-auto text-[14px] leading-[25.2px] text-ink"
        data-composer-rich-editor data-suggest-open={suggestOpen}
        style={{ maxHeight: expanded ? undefined : "min(45vh, 15rem)" }}
      >
        <EditorContent editor={editor} />
      </div>
    </ComposerInputArea>
    </div>
  );
}
