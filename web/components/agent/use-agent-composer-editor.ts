"use client";

// Agent 输入区 TipTap 内核：doc 为单一事实源（行内 mention/附件/Skill/占位 token）。
// 对外只暴露 doc 派生态（docText/hasContent/isEmpty）与句柄（snapshot/addTokens/
// removeTokens/resetDraft/focus）；skill 解绑 = 用户删 token → 回传 onRemoveSkill。

import { useEffect, useRef, useState } from "react";
import { useEditor, type Editor } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import type { EditorView } from "@tiptap/pm/view";
import type { AgentSendAttachment } from "@/lib/zhiying/studio-agent/types";
import type { AgentMentionItem } from "./agent-panel-types";
import {
  buildAgentDraftHtml,
  collectDocTokens,
  composerSnapshot,
  createAgentMentionExtension,
  insertTokensAtEnd,
  removeTokensById,
  skillToken,
  type AgentComposerToken,
} from "./agent-composer-tokens";

/** Agent 输入区的外部句柄：面板经此读写 doc（替代旧的 draft/mentions/attachments 三份状态）。 */
export interface AgentComposerHandle {
  focus: () => void;
  /** 重建草稿（prefill/快捷动作/提交后清空）；skill token 由调用方决定是否保留。 */
  resetDraft: (text: string, tokens?: AgentComposerToken[]) => void;
  /** 文末补插 token（预置 mention / 引用节点 / 上传完成），同 id 去重。 */
  addTokens: (tokens: AgentComposerToken[]) => void;
  removeTokens: (ids: string[]) => void;
  /** 提交快照：text 含 @mention；attachments = attachment 角色 token 派生。 */
  snapshot: () => { text: string; tokens: AgentComposerToken[]; attachments: AgentSendAttachment[] };
}

export function useAgentComposerEditor({
  composerRef,
  initialDraft = "",
  locked,
  mentionItems,
  sessionSkills,
  onRemoveSkill,
  onKeyDown,
  onPasteImages,
  onSuggestOpenChange,
}: {
  composerRef?: React.RefObject<AgentComposerHandle | null>;
  initialDraft?: string;
  locked: boolean;
  mentionItems: AgentMentionItem[];
  sessionSkills?: Array<{ id: string; name: string }>;
  onRemoveSkill?: (skillId: string) => void;
  /** 宿主键位（技能弹层导航 / Escape 上抛 / Enter 提交）；return true 表示已消费。 */
  onKeyDown?: (view: EditorView, event: KeyboardEvent) => boolean;
  onPasteImages?: (files: File[]) => void;
  onSuggestOpenChange?: (open: boolean) => void;
}) {
  const mentionItemsRef = useRef(mentionItems);
  mentionItemsRef.current = mentionItems;
  const skillsRef = useRef(sessionSkills ?? []);
  skillsRef.current = sessionSkills ?? [];
  const onRemoveSkillRef = useRef(onRemoveSkill);
  onRemoveSkillRef.current = onRemoveSkill;
  const onKeyDownRef = useRef(onKeyDown);
  onKeyDownRef.current = onKeyDown;
  const onPasteImagesRef = useRef(onPasteImages);
  onPasteImagesRef.current = onPasteImages;
  const onSuggestOpenRef = useRef(onSuggestOpenChange);
  onSuggestOpenRef.current = onSuggestOpenChange;
  // doc 内 skill token 的上一份 id 集：与更新后比对得出「用户手动删掉的是哪条」。
  const prevSkillIdsRef = useRef<string[]>([]);
  const [docState, setDocState] = useState({ text: "", isEmpty: true, hasContent: false });

  const editor = useEditor({
    extensions: [
      Document,
      Paragraph,
      Text,
      createAgentMentionExtension(() => mentionItemsRef.current, (open) => onSuggestOpenRef.current?.(open)),
    ],
    content: buildAgentDraftHtml(initialDraft, []),
    editorProps: {
      attributes: {
        "aria-label": "Agent 输入",
        role: "combobox",
        "aria-expanded": "false",
        class: "composer-rich-editor outline-none",
      },
      handleDOMEvents: {
        // Ctrl+V 图片 → 项目资产附件（宿主校验 projectId 后才传入 onPasteImages）。
        paste: (_view, event) => {
          const files = [...(event.clipboardData?.items ?? [])]
            .map((item) => (item.kind === "file" ? item.getAsFile() : null))
            .filter((file): file is File => Boolean(file && file.type.startsWith("image/")));
          if (!files.length || !onPasteImagesRef.current) return false;
          event.preventDefault();
          onPasteImagesRef.current(files);
          return true;
        },
      },
      handleKeyDown: (view, event) => {
        // IME 组词中的按键不属于提交/导航（旧 textarea 同款守卫，防吞字）。
        if (event.isComposing || event.keyCode === 229) return false;
        return onKeyDownRef.current?.(view, event) ?? false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      reportDoc(ed);
      syncSkillMeta(ed);
    },
    onCreate: ({ editor: ed }) => reportDoc(ed),
  });

  const reportDoc = (ed: Editor) => {
    // hasContent 必须与 submitPrompt 的可提交判据一致：skill/pending token 既不进文本
    // 也不派生附件，计入会让发送键亮起而提交早退（基线该态为禁用）。
    const { text, attachments } = composerSnapshot(ed);
    setDocState({
      text,
      isEmpty: ed.isEmpty,
      hasContent: text.trim().length > 0 || attachments.length > 0,
    });
  };

  // skill token 被用户当作整体删掉 → 视为解绑该 Skill，回传宿主同步 sessionSkills。
  const syncSkillMeta = (ed: Editor) => {
    const ids = collectDocTokens(ed)
      .filter((token) => token.role === "skill")
      .map((token) => token.id.slice("skill:".length));
    const removed = prevSkillIdsRef.current.filter((id) => !ids.includes(id));
    prevSkillIdsRef.current = ids;
    for (const id of removed) {
      if (skillsRef.current.some((skill) => skill.id === id)) onRemoveSkillRef.current?.(id);
    }
  };

  // sessionSkills 上行 → doc 缺则补插（用户删 token 已在 syncSkillMeta 解绑，不会回补）。
  useEffect(() => {
    if (!editor) return;
    const present = new Set(collectDocTokens(editor).map((token) => token.id));
    const missing = (sessionSkills ?? []).map(skillToken).filter((token) => !present.has(token.id));
    if (missing.length) insertTokensAtEnd(editor, missing);
  }, [editor, sessionSkills]);

  useEffect(() => {
    editor?.setEditable(!locked);
  }, [editor, locked]);

  useEffect(() => {
    if (!composerRef || !editor) return;
    composerRef.current = {
      focus: () => editor.commands.focus("end"),
      resetDraft: (text, tokens = []) => {
        const skills = collectDocTokens(editor).filter((token) => token.role === "skill");
        editor.commands.setContent(buildAgentDraftHtml(text, [...skills, ...tokens]));
      },
      addTokens: (tokens) => insertTokensAtEnd(editor, tokens),
      removeTokens: (ids) => removeTokensById(editor, ids),
      snapshot: () => composerSnapshot(editor),
    };
    return () => {
      composerRef.current = null;
    };
  }, [composerRef, editor]);

  return { editor, docState };
}
