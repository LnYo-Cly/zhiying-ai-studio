"use client";

import { type Extension, Mark, mergeAttributes } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";

import type { RichTextDocument } from "@/lib/zhiying/workflow-model";
import { RichTextToolbar } from "./rich-text-toolbar";

// LibTV §11.8 toolbar offers a background-color ("背景色") button. StarterKit
// does not ship a highlight extension, and we are not allowed to add npm
// dependencies for this. We register a minimal inline Highlight mark via
// `Mark.create` from the already-available `@tiptap/core` so the button is
// functional and the resulting JSON stays compatible with the workflow
// document schema (see `richTextMarkTypes` in workflow-model.ts).
const HighlightMark = Mark.create({
  name: "highlight",
  inclusive: false,
  excludes: "",
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-color") || element.style.backgroundColor || null,
        renderHTML: (attributes) => (attributes.color ? { "data-color": attributes.color, style: `background-color: ${attributes.color}` } : {}),
      },
    };
  },
  parseHTML() {
    return [
      { tag: "mark" },
      { tag: "span[data-highlight]" },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ["mark", mergeAttributes(HTMLAttributes), 0];
  },
});

export function RichTextEditor({
  content,
  onChange,
  onEscape,
  onExpand,
  expanded = false,
  compact = false,
  variant = "panel",
  canvasZoom = 1,
}: {
  content: RichTextDocument;
  onChange: (next: RichTextDocument) => void;
  onEscape?: () => void;
  /** Open the full-screen editor. When inside the dialog, this collapses back. */
  onExpand?: () => void;
  /** Renders the expand/collapse icon in the correct state. */
  expanded?: boolean;
  compact?: boolean;
  /**
   * LibTV §11.9:
   * - `panel` (default) renders the bordered shell used inside the detail
   *   drawer and the expand dialog.
   * - `inline` renders a floating toolbar above the node and a transparent
   *   editor surface that replaces the node body — used when double-clicking
   *   a text node enters TipTap editing without leaving the canvas.
   */
  variant?: "panel" | "inline";
  /** Counter-scale factor (1/zoom) used only by the `inline` variant. */
  canvasZoom?: number;
}) {
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: false, underline: false }), HighlightMark as Extension],
    content,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: [
          `markdown-content w-full max-w-full outline-none whitespace-pre-wrap break-words ${variant === "inline" ? "h-full min-h-0 max-h-full overflow-y-auto overscroll-contain" : "min-h-[100px]"}`,
          "[&_h1]:mb-[0.5em] [&_h1]:text-[1.5em] [&_h1]:font-bold [&_h1]:leading-tight",
          "[&_h2]:mb-[0.5em] [&_h2]:text-[1.25em] [&_h2]:font-semibold [&_h2]:leading-tight",
          "[&_h3]:mb-[0.5em] [&_h3]:text-[1.1em] [&_h3]:font-semibold [&_h3]:leading-tight",
          "[&_p]:mb-[0.5em] [&_p:last-child]:mb-0",
          "[&_ul]:my-[0.5em] [&_ul]:list-disc [&_ul]:pl-[1.5em]",
          "[&_ol]:my-[0.5em] [&_ol]:list-decimal [&_ol]:pl-[1.5em]",
          "[&_li]:my-[0.15em] [&_hr]:my-[0.75em] [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-line-strong",
        ].join(" "),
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

  // LibTV §11.9: the inline editor must grab focus on mount so typing works
  // immediately after double-click enters the node-inline editor. We avoid
  // TipTap's `autofocus` option (which fires during editor creation and can
  // throw in jsdom where `getClientRects` is missing) and instead focus
  // explicitly here once `editor` becomes available. The native DOM focus
  // places the cursor at the default position without triggering
  // ProseMirror's `scrollIntoView`, and subsequent typing / click / selection
  // changes all work normally.
  useEffect(() => {
    if ((!expanded && variant !== "inline") || !editor || editor.isDestroyed) return;
    const dom = editor.view.dom as HTMLElement;
    if (document.activeElement !== dom) dom.focus();
  }, [editor]);

  if (!editor) return <div className="min-h-36 animate-pulse rounded-md bg-surface-node" />;
  const ed = editor;

  // LibTV §11.9 inline variant: the editor replaces the node body while a
  // floating toolbar sits above the node. There is no Dialog shell — Escape
  // exits to node view, the expand button opens the fixed overlay. Returning
  // a fragment keeps the editor absolutely positioned by the caller.
  if (variant === "inline") {
    const safeZoom = canvasZoom > 0 ? canvasZoom : 1;
    const toolbarWidth = 535;
    // LibTV §11.9: two-layer positioning keeps the toolbar centered on the
    // node at every zoom without the translateX(-50%)+scale() compounding
    // drift. The outer div is a 0-size anchor pinned to the node's top-center
    // (left:50% of the parent card). The inner toolbar is counter-scaled
    // (scale(1/zoom)) around its own center-top, so the toolbar's visual
    // top-center always sits 82 screen pixels above the node's top-center.
    return (
      <>
        <div style={{ position: "absolute", left: "50%", top: 0, width: 0, height: 0, pointerEvents: "none" }}>
          <div
            data-rich-text-toolbar
            data-node-floating-ui
            className="absolute z-40 flex flex-nowrap items-center gap-2 rounded-[12px] border border-line-strong bg-surface-toolbar p-2 backdrop-blur-[16px] shadow-[0_4px_10px_rgba(0,0,0,0.12),0_8px_24px_rgba(0,0,0,0.18)]"
            style={{
              width: toolbarWidth,
              left: -toolbarWidth / 2,
              top: -82 / safeZoom,
              transform: `scale(${1 / safeZoom})`,
              transformOrigin: "center top",
              pointerEvents: "auto",
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <RichTextToolbar editor={ed} expanded={false} onExpand={onExpand} variant="inline" />
          </div>
        </div>
        <div
          // LibTV §11.12 + create-flow card layering: the inline editor surface
          // must sit ABOVE the selected node article. The article carries
          // z-30 (selected shellClass) and its own `!bg-surface-app`; a sibling
          // editor at z-10 was rendered *behind* that empty article and was
          // therefore invisible. z-40 places the editor above the article
          // while staying below the floating toolbar (also z-40, anchored in a
          // separate zero-size wrapper so the two never overlap).
          className="absolute inset-0 z-40 min-h-0 min-w-0 max-w-full cursor-text overflow-hidden px-4 py-3 text-[14px] leading-[24px] text-ink"
          style={{ pointerEvents: "auto", overflowWrap: "anywhere", wordBreak: "break-word" }}
          data-rich-text-inline-editor
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === "Escape" && onEscape) {
              event.preventDefault();
              onEscape();
            }
          }}
        >
          <EditorContent editor={editor} className="h-full min-h-0 min-w-0 max-w-full overflow-hidden [&_.ProseMirror]:min-w-0 [&_.ProseMirror]:max-w-full [&_.ProseMirror]:[overflow-wrap:anywhere] [&_.ProseMirror]:[word-break:break-word]" />
        </div>
      </>
    );
  }

  // LibTV §11.9: when `expanded` is true the editor lives inside the fixed
  // overlay (RichTextEditorDialog), which already supplies the dark shell.
  // Dropping the bordered panel wrapper here avoids a double-shell and keeps
  // the toolbar + editor surface as the only content layer.
  const panelShell = expanded
    ? ""
    : `overflow-hidden rounded-md border border-[#34373d] bg-[#17181a] ${compact ? "" : "shadow-[0_12px_30px_rgba(0,0,0,0.2)]"}`;
  // LibTV §11.11: expanded toolbar lives in a `sticky top-0` container so it
  // stays pinned at the top of the scrollable max-w-3xl column while the
  // editor body scrolls beneath it. The inline/panel variant keeps
  // `relative` positioning so the highlight popover anchors correctly.
  return (
    <div className={panelShell}>
      <RichTextToolbar editor={ed} expanded={expanded} onExpand={onExpand} variant="panel" />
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
  // LibTV §11.11/§11.12 expand layer: a SINGLE fixed `inset:0` overlay — no
  // second bordered editor card. Background `rgba(10,10,10,.95)` with an 8px
  // backdrop blur; z-index 400 so it sits above the canvas chrome. The 56px
  // header carries the node title on the left and a 28×28 close button
  // (labelled "关闭 (ESC)") on the right. The body is a `flex-1` scroll
  // region with a centered `max-w-3xl` column; the toolbar lives in a
  // `sticky top-0` container (see RichTextEditor `expanded`) so it stays
  // pinned while the editor content scrolls under it. Escape returns the
  // user to whatever state the caller keeps (inline node editing or the
  // detail drawer), so `editingTextNodeId` is left to the caller.
  return (
    <div
      className="fixed inset-0 z-[400] grid place-items-center bg-[rgba(10,10,10,0.72)] p-5 backdrop-blur-[8px]"
      role="dialog"
      aria-modal="true"
      aria-label={`编辑 ${title}`}
      data-rich-text-dialog
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDownCapture={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div
        data-rich-text-dialog-panel
        className="flex h-[582.5px] w-[800px] max-h-[90dvh] max-w-[90vw] flex-col overflow-hidden rounded-[16px] border border-line-strong bg-surface-toolbar shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#ffffff14] px-6">
          <h2 className="truncate text-[16px] leading-[24px] text-white/90">{title}</h2>
          <button
            type="button"
            className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-hover hover:text-white"
            onClick={onClose}
            aria-label="关闭 (ESC)"
            title="关闭 (ESC)"
          >
            <X className="size-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl px-6 py-4">
            {/* LibTV §11.9: the fixed layer is an 800×582.5 floating panel
                inside a dark viewport mask; the editor and toolbar remain the
                same TipTap surface used by inline editing. */}
            <RichTextEditor content={content} onChange={onChange} onEscape={onClose} expanded />
          </div>
        </div>
      </div>
    </div>
  );
}

// Re-exported so callers that only need the plain-text extractor stay decoupled
// from the workflow-model module surface.
export type { RichTextDocument as RichTextDocumentValue } from "@/lib/zhiying/workflow-model";
// Unused-parameter helper kept for callers that pass children-like props.
export type RichTextChildren = ReactNode;
