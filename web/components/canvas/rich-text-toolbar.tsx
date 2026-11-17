"use client";

import type { Editor } from "@tiptap/core";
import { Bold, Code2, Copy, Eraser, Heading1, Heading2, Heading3, Italic, List, ListOrdered, Maximize2, Minimize2, Pilcrow, Quote, Redo2, SeparatorHorizontal, SquareCode, Strikethrough, Undo2, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useState, type ComponentType } from "react";
import { extractRichTextPlainText } from "@/lib/zhiying/workflow-model";

const HIGHLIGHT_COLORS: Array<string | null> = [null, "#F53F3F", "#FF981E", "#FFC600", "#1ED869", "#00DBCD", "#00B0FF", "#904BFF", "#E500FF", "#696969"];

function BackgroundColorSwatch({ className }: { className?: string }) {
  return <span className={`relative grid place-items-center ${className ?? ""}`} aria-hidden="true"><span className="size-3.5 rounded-sm border border-ink-floor/70 bg-white/10" /><span className="absolute bottom-[1px] h-[2px] w-3.5 rounded-full bg-[#ff981e]" /></span>;
}

export function RichTextToolbar({ editor, expanded, onExpand, variant }: { editor: Editor; expanded: boolean; onExpand?: () => void; variant: "inline" | "panel" }) {
  const [highlightOpen, setHighlightOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!highlightOpen) return;
    const close = (event: MouseEvent) => { if (!(event.target as HTMLElement | null)?.closest("[data-highlight-popover]")) setHighlightOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setHighlightOpen(false); };
    window.addEventListener("mousedown", close); window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", escape); };
  }, [highlightOpen]);
  const handleCopy = useCallback(() => {
    const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    if (!clipboard) return;
    clipboard.writeText(extractRichTextPlainText(editor.getJSON())).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1200); }).catch(() => {});
  }, [editor]);
  const applyListKind = (kind: "bulletList" | "orderedList") => {
    const chain = editor.chain().focus();
    if (editor.isActive("heading")) chain.setParagraph();
    chain[kind === "bulletList" ? "toggleBulletList" : "toggleOrderedList"]().run();
  };
  const controls: Array<{ id: string; group: number; label: string; icon: ComponentType<{ className?: string }>; active: boolean; action: () => void; disabled?: boolean }> = [
    { id: "undo", group: 0, label: "撤销", icon: Undo2, active: false, action: () => editor.chain().focus().undo().run() },
    { id: "redo", group: 0, label: "重做", icon: Redo2, active: false, action: () => editor.chain().focus().redo().run() },
    { id: "background", group: 1, label: "背景色", icon: BackgroundColorSwatch, active: editor.isActive("highlight"), action: () => setHighlightOpen((value) => !value) },
    { id: "heading-1", group: 2, label: "标题 1", icon: Heading1, active: editor.isActive("heading", { level: 1 }), action: () => editor.chain().focus().setHeading({ level: 1 }).run() },
    { id: "heading-2", group: 2, label: "标题 2", icon: Heading2, active: editor.isActive("heading", { level: 2 }), action: () => editor.chain().focus().setHeading({ level: 2 }).run() },
    { id: "heading-3", group: 2, label: "标题 3", icon: Heading3, active: editor.isActive("heading", { level: 3 }), action: () => editor.chain().focus().setHeading({ level: 3 }).run() },
    { id: "paragraph", group: 2, label: "正文", icon: Pilcrow, active: editor.isActive("paragraph"), action: () => editor.chain().focus().setParagraph().run() },
    { id: "bold", group: 3, label: "粗体", icon: Bold, active: editor.isActive("bold"), action: () => editor.chain().focus().toggleBold().run() },
    { id: "italic", group: 3, label: "斜体", icon: Italic, active: editor.isActive("italic"), action: () => editor.chain().focus().toggleItalic().run() },
    { id: "strike", group: 3, label: "删除线", icon: Strikethrough, active: editor.isActive("strike"), action: () => editor.chain().focus().toggleStrike().run() },
    { id: "bullet-list", group: 4, label: "无序列表", icon: List, active: editor.isActive("bulletList"), action: () => applyListKind("bulletList") },
    { id: "ordered-list", group: 4, label: "有序列表", icon: ListOrdered, active: editor.isActive("orderedList"), action: () => applyListKind("orderedList") },
    { id: "quote", group: 5, label: "引用", icon: Quote, active: editor.isActive("blockquote"), action: () => editor.chain().focus().toggleBlockquote().run() },
    { id: "code", group: 6, label: "行内代码", icon: Code2, active: editor.isActive("code"), action: () => editor.chain().focus().toggleCode().run() },
    { id: "code-block", group: 6, label: "代码块", icon: SquareCode, active: editor.isActive("codeBlock"), action: () => editor.chain().focus().toggleCodeBlock().run() },
    { id: "clear", group: 6, label: "清除格式", icon: Eraser, active: false, action: () => editor.chain().focus().clearNodes().unsetAllMarks().run() },
    { id: "divider", group: 7, label: "分割线", icon: SeparatorHorizontal, active: false, action: () => editor.chain().focus().setHorizontalRule().run() },
    { id: "copy", group: 8, label: copied ? "已复制内容" : "复制内容", icon: Copy, active: copied, action: handleCopy },
    { id: "expand", group: 8, label: expanded ? "收起编辑" : "展开编辑", icon: expanded ? Minimize2 : Maximize2, active: expanded, action: () => onExpand?.(), disabled: !onExpand },
  ].filter((control) => !expanded || control.id !== "expand");
  const button = (active: boolean) => `grid size-8 shrink-0 place-items-center rounded-lg transition ${active ? "bg-surface-hover text-ink-bright" : "text-ink-muted opacity-70 hover:bg-surface-hover hover:text-ink hover:opacity-100"} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent`;
  const container = variant === "inline" ? "relative flex flex-nowrap items-center gap-2" : expanded ? "mx-auto mb-1 mt-3 flex w-fit flex-nowrap items-center gap-2 rounded-[12px] border border-line-strong bg-surface-popover/95 p-2 shadow-card backdrop-blur-xl" : "relative flex flex-nowrap items-center gap-2 rounded-t-[12px] border-b border-line-soft bg-surface-toolbar p-2";
  const popover = "absolute left-2 top-[calc(100%+6px)] z-50 grid grid-cols-5 gap-1 rounded-xl border border-line-strong bg-surface-panel p-2 shadow-pop";
  return <div className={container} onMouseDown={(event) => event.preventDefault()}>
    {controls.map(({ id, group, label, icon: Icon, active, action, disabled }, index) => <Fragment key={id}>
      {index > 0 && controls[index - 1].group !== group ? <span className="h-4 shrink-0" style={{ borderLeft: "0.5px solid var(--ln)" }} aria-hidden="true" /> : null}
      <button type="button" disabled={disabled} className={button(active)} onMouseDown={(event) => event.preventDefault()} onClick={action} aria-label={label} title={label}><Icon className="size-4" /></button>
    </Fragment>)}
    {highlightOpen ? <div data-highlight-popover className={popover} role="group" aria-label="背景色选项">
      <button type="button" className="grid size-9 place-items-center rounded-lg text-ink-muted hover:bg-surface-hover" onMouseDown={(event) => event.preventDefault()} onClick={() => { editor.chain().focus().unsetMark("highlight").run(); setHighlightOpen(false); }} aria-label="清除背景色"><X className="size-3.5" /></button>
      {HIGHLIGHT_COLORS.map((color) => <button key={color ?? "transparent"} type="button" className="grid size-9 place-items-center rounded-lg hover:bg-surface-hover" onMouseDown={(event) => event.preventDefault()} onClick={() => { const chain = editor.chain().focus(); if (color) chain.setMark("highlight", { color }).run(); else chain.unsetMark("highlight").run(); setHighlightOpen(false); }} aria-label={`背景色 ${color}`}><span className={`size-7 rounded-full border border-white/15 ${color ? "" : "bg-surface-toolbar"}`} style={color ? { backgroundColor: color } : undefined}>{!color ? <span className="block h-full w-full rounded-full border border-dashed border-ink-floor/70" /> : null}</span></button>)}
    </div> : null}
  </div>;
}
