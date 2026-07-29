"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Code2, Italic, List, ListOrdered, Quote, X } from "lucide-react";
import { useEffect } from "react";

import type { RichTextDocument } from "@/lib/zhiying/workflow-model";

export function RichTextEditor({
  content,
  onChange,
  onEscape,
  compact = false,
}: {
  content: RichTextDocument;
  onChange: (next: RichTextDocument) => void;
  onEscape?: () => void;
  compact?: boolean;
}) {
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: false, underline: false })],
    content,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "min-h-36 w-full outline-none",
        "data-rich-text-input": "true",
      },
    },
    onUpdate: ({ editor: nextEditor }) => onChange(nextEditor.getJSON() as RichTextDocument),
  });

  useEffect(() => {
    if (!editor) return;
    const next = JSON.stringify(content);
    if (JSON.stringify(editor.getJSON()) !== next) {
      editor.commands.setContent(content, { emitUpdate: false });
    }
  }, [content, editor]);

  if (!editor) return <div className="min-h-36 animate-pulse rounded-md bg-[#202225]" />;

  const controls = [
    { label: "粗体", icon: Bold, active: editor.isActive("bold"), action: () => editor.chain().focus().toggleBold().run() },
    { label: "斜体", icon: Italic, active: editor.isActive("italic"), action: () => editor.chain().focus().toggleItalic().run() },
    { label: "无序列表", icon: List, active: editor.isActive("bulletList"), action: () => editor.chain().focus().toggleBulletList().run() },
    { label: "有序列表", icon: ListOrdered, active: editor.isActive("orderedList"), action: () => editor.chain().focus().toggleOrderedList().run() },
    { label: "引用", icon: Quote, active: editor.isActive("blockquote"), action: () => editor.chain().focus().toggleBlockquote().run() },
    { label: "代码块", icon: Code2, active: editor.isActive("codeBlock"), action: () => editor.chain().focus().toggleCodeBlock().run() },
  ];

  return (
    <div className={`overflow-hidden rounded-md border border-[#34373d] bg-[#17181a] ${compact ? "" : "shadow-[0_12px_30px_rgba(0,0,0,0.2)]"}`}>
      <div className="flex items-center gap-0.5 border-b border-[#303237] bg-[#202225] p-1">
        {controls.map(({ label, icon: Icon, active, action }) => (
          <button
            key={label}
            type="button"
            className={`grid size-7 place-items-center rounded-md transition ${active ? "bg-[#3b3e44] text-white" : "text-[#9ca0a8] hover:bg-[#303237] hover:text-white"}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={action}
            aria-label={label}
            title={label}
          >
            <Icon className="size-3.5" />
          </button>
        ))}
      </div>
      <div className="cursor-text px-3 py-2 text-sm leading-6 text-[#e4e5e7]" onKeyDown={(event) => {
        if (event.key === "Escape" && onEscape) {
          event.preventDefault();
          onEscape();
        }
      }}>
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

export function RichTextEditorDialog({
  title,
  content,
  onChange,
  onClose,
}: {
  title: string;
  content: RichTextDocument;
  onChange: (next: RichTextDocument) => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0c0d0f]/82 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`编辑 ${title}`} onPointerDown={(event) => event.stopPropagation()} onKeyDownCapture={(event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }}>
      <section className="flex h-full w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#3a3d44] bg-[#18191b] shadow-[0_24px_70px_rgba(0,0,0,0.48)]">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-[#303237] px-4">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-[#f1f1f2]">{title}</h2>
            <p className="text-[11px] text-[#858a93]">富文本内容会以 JSON 保存，节点仅展示纯文本预览。</p>
          </div>
          <button type="button" className="grid size-8 shrink-0 place-items-center rounded-md text-[#9ca0a8] hover:bg-[#2a2c30] hover:text-white" onClick={onClose} aria-label="关闭富文本编辑器" title="关闭">
            <X className="size-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <RichTextEditor content={content} onChange={onChange} onEscape={onClose} />
        </div>
      </section>
    </div>
  );
}
