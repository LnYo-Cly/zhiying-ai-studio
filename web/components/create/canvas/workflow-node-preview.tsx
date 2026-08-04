"use client";

import { Fragment, type ComponentType, type ReactNode } from "react";
import type { JSONContent } from "@tiptap/core";
import { FileText, Film, ImageIcon, Music, Volume2 } from "lucide-react";
import {
  getTextContentPlainText,
  getWorkflowNodeTemplate,
  type RichTextDocument,
  type TryActionKind,
  type WorkflowNode,
  type WorkflowNodeKind,
} from "@/lib/zhiying/workflow-model";
import { nodeKindMeta } from "./canvas-types";

export function RichTextPreview({ document }: { document: RichTextDocument }) {
  return (
    <div
      className="markdown-content max-h-full overflow-auto text-[14px] leading-[1.8] text-[#e4e4e4] [&_h1]:mb-[0.5em] [&_h1]:text-[1.5em] [&_h1]:font-bold [&_h1]:leading-tight [&_h2]:mb-[0.5em] [&_h2]:text-[1.25em] [&_h2]:font-semibold [&_h2]:leading-tight [&_h3]:mb-[0.5em] [&_h3]:text-[1.1em] [&_h3]:font-semibold [&_h3]:leading-tight [&_p]:mb-[0.5em] [&_p:last-child]:mb-0 [&_ul]:my-[0.5em] [&_ul]:list-disc [&_ul]:pl-[1.5em] [&_ol]:my-[0.5em] [&_ol]:list-decimal [&_ol]:pl-[1.5em] [&_li]:my-[0.15em] [&_hr]:my-[0.75em] [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-[#525252]"
      data-rich-text-preview-content
    >
      {document.content?.map((node, index) => renderRichTextPreviewNode(node, `${index}`))}
    </div>
  );
}

function renderRichTextPreviewNode(node: JSONContent, key: string): ReactNode {
  const children = node.content?.map((child, index) => renderRichTextPreviewNode(child, `${key}.${index}`));

  switch (node.type) {
    case "text":
      return renderRichTextPreviewText(node, key);
    case "hardBreak":
      return <br key={key} />;
    case "paragraph":
      return <p key={key} className="whitespace-pre-wrap break-words">{children?.length ? children : "\u00a0"}</p>;
    case "heading": {
      const level = typeof node.attrs?.level === "number" ? node.attrs.level : 1;
      const className = level === 1
        ? "text-[1.5em] font-bold leading-tight"
        : level === 2
          ? "text-[1.25em] font-semibold leading-tight"
          : "text-[1.1em] font-semibold leading-tight";
      if (level === 1) return <h1 key={key} className={className}>{children}</h1>;
      if (level === 2) return <h2 key={key} className={className}>{children}</h2>;
      return <h3 key={key} className={className}>{children}</h3>;
    }
    case "bulletList":
      return <ul key={key} className="list-disc pl-[1.5em]">{children}</ul>;
    case "orderedList":
      return <ol key={key} className="list-decimal pl-[1.5em]">{children}</ol>;
    case "listItem":
      return <li key={key} className="my-[0.15em] pl-1">{children}</li>;
    case "blockquote":
      return <blockquote key={key} className="border-l-2 border-[#525252] pl-3 text-[#c4c4c4]">{children}</blockquote>;
    case "codeBlock":
      return <pre key={key} className="overflow-x-auto rounded-md bg-[#101010] px-3 py-2 font-mono text-[12px] leading-[1.6] text-[#d4d4d4]"><code>{children}</code></pre>;
    case "horizontalRule":
      return <hr key={key} className="my-[0.75em] border-0 border-t border-[#525252]" />;
    default:
      return <Fragment key={key}>{children}</Fragment>;
  }
}

function renderRichTextPreviewText(node: JSONContent, key: string) {
  let content: ReactNode = node.text ?? "";
  for (const mark of node.marks ?? []) {
    switch (mark.type) {
      case "bold":
        content = <strong>{content}</strong>;
        break;
      case "italic":
        content = <em>{content}</em>;
        break;
      case "strike":
        content = <s>{content}</s>;
        break;
      case "code":
        content = <code className="rounded bg-[#2a2a2a] px-1 font-mono text-[0.9em]">{content}</code>;
        break;
      case "highlight": {
        const color = typeof mark.attrs?.color === "string" ? mark.attrs.color : "rgba(250,204,21,.35)";
        content = <mark className="rounded px-0.5 text-inherit" style={{ backgroundColor: color }}>{content}</mark>;
        break;
      }
      default:
        break;
    }
  }
  return <span key={key}>{content}</span>;
}

export function renderMiniPreview(
  node: WorkflowNode,
  previewTone: string,
  template: ReturnType<typeof getWorkflowNodeTemplate>,
  onTryAction: (action: TryActionKind) => void,
) {
  const assets = node.preview.assets ?? [];
  const primaryAsset = assets[0];
  const previewText = node.content?.kind === "text" ? getTextContentPlainText(node.content) || node.preview.text : node.preview.text;

  // Check if node has actual generated/entered content
  const hasContent = (() => {
    const c = node.content;
    if (!c) return assets.length > 0;
    if (c.kind === "image") return !!(c.url || c.base64 || (c as { urls?: string[] }).urls?.length);
    if (c.kind === "video") return !!(c.videoUrl);
    if (c.kind === "audio") return !!((c as { audioUrl?: string }).audioUrl || c.base64);
    if (c.kind === "text") return !!(getTextContentPlainText(c).trim());
    return !!(assets.length || previewText);
  })();

  // LibTV §11.8: a text node that has been opened in the rich text editor at
  // least once collapses to a ~350x200 "soft empty" state when the body is
  // empty, instead of returning to the 350x350 try-actions empty state.
  const isTextSoftEmpty = node.kind === "text"
    && node.config?.textEditorOpened === true
    && !hasContent;
  if (isTextSoftEmpty) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-3 bg-[#171717] px-6 py-5 text-center">
        <FileText className="size-10 text-white/10" aria-hidden="true" />
        <p className="text-[14px] leading-[1.8] text-[#525252]">请编写内容，开始你的创作。</p>
      </div>
    );
  }

  if (node.kind === "text" && hasContent) {
    return (
      <div className="size-full overflow-hidden bg-[#171717] px-6 py-5 text-left" data-rich-text-preview>
        {node.content?.kind === "text" && node.content.document ? (
          <RichTextPreview document={node.content.document} />
        ) : (
          <p className="whitespace-pre-wrap break-words text-[14px] leading-[1.8] text-[#e4e4e4]">
            {previewText}
          </p>
        )}
      </div>
    );
  }

  // Empty state: big centered type icon + "尝试:" gradient actions
  if (!hasContent && template && template.tryActions.length > 0) {
    const tryIcons: Record<TryActionKind, ComponentType<{ className?: string }>> = {
      "open-text-editor": FileText,
      "create-video": Film,
      "create-image": ImageIcon,
      "create-audio": Volume2,
      "audio-to-video": Film,
    };
    const TypeIcon = node.kind === "audio" ? Music : nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">]?.icon;
    const isTextEmpty = node.kind === "text";
    // LibTV §11.8: hover bg ≈ rgba(255,255,255,0.047), ~150ms transition.
    const hoverBg = isTextEmpty ? "hover:bg-white/[0.047]" : "hover:bg-white/5";
    return (
      <div className={`flex size-full flex-col ${isTextEmpty ? "bg-[#262626] p-6 pb-5" : "bg-[#191b1e] p-2.5 pb-2"}`}>
        <div className="flex flex-1 items-center justify-center">
          {TypeIcon && <TypeIcon className={isTextEmpty ? "size-12 text-white/10" : "size-8 text-white/10"} />}
        </div>
        <div>
          <span className={isTextEmpty ? "text-[14px] text-[#919191]" : "text-[10px] text-[#6b7079]"}>尝试：</span>
          <div className={isTextEmpty ? "mt-2 space-y-2" : "mt-0.5 space-y-0.5"}>
            {template.tryActions.map((action) => {
              const ActionIcon = tryIcons[action.action];
              return (
                <button key={action.label} type="button" className={`flex items-center gap-2 text-left transition-colors duration-150 ${isTextEmpty ? `min-h-9 w-full rounded-lg px-3 ${hoverBg}` : `w-full gap-1.5 rounded px-0.5 py-0.5 ${hoverBg}`}`} onClick={(e) => { e.stopPropagation(); onTryAction(action.action); }}>
                  {ActionIcon && <ActionIcon className={isTextEmpty ? "size-4 shrink-0 text-white" : "size-3 shrink-0 text-white/40"} />}
                  <span className={isTextEmpty ? "text-[14px] font-medium text-[#f7f7f7]" : `bg-gradient-to-r ${action.gradient} bg-clip-text text-[11px] font-medium text-transparent`}>{action.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (node.preview.kind === "image-grid") {
    return (
      <div className="grid size-full grid-cols-3 gap-1 bg-[#191b1e] p-1">
        {[0, 1, 2].map((index) => (
          <div key={index} className={`size-full min-w-0 rounded-[6px] bg-gradient-to-br ${previewTone} ${index === 1 ? "brightness-125" : ""}`} />
        ))}
      </div>
    );
  }

  if (node.preview.kind === "image" || node.preview.kind === "stack") {
    if (primaryAsset) {
      return <div className="relative size-full overflow-hidden bg-[#191b1e]"><img src={primaryAsset} alt="" className="size-full object-cover" /></div>;
    }
    return <div className={`relative grid size-full place-items-center overflow-hidden bg-gradient-to-br ${previewTone} text-[10px] font-semibold text-white/45`}><div className="absolute inset-0 bg-[radial-gradient(circle_at_68%_24%,rgba(255,255,255,0.22),transparent_18%)]" /><span className="relative">上传参考</span></div>;
  }

  if (node.preview.kind === "video") {
    return (
      <div className={`relative size-full overflow-hidden bg-gradient-to-br ${previewTone}`}>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_60%_26%,rgba(255,255,255,0.24),transparent_16%)]" />
        <span className="absolute inset-0 grid place-items-center bg-black/12 text-white/75"><Film className="size-5 drop-shadow" /></span>
      </div>
    );
  }

  return (
    <div className={`flex size-full flex-col justify-between bg-gradient-to-br ${previewTone} p-2.5`}>
      <p className="line-clamp-3 text-[11px] leading-[17px] text-white/72">{previewText ?? node.summary}</p>
      <span className="text-[9px] font-black uppercase tracking-[0.12em] text-white/36">{node.preview.caption}</span>
    </div>
  );
}

