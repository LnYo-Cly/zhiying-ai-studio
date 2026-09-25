"use client";

import { Fragment, type ComponentType, type ReactNode } from "react";
import type { JSONContent } from "@tiptap/core";
import { FileText, Film, ImageIcon, Music, Upload, Volume2, Workflow as WorkflowIcon } from "lucide-react";
import {
  getTextContentPlainText,
  getWorkflowNodeTemplate,
  type RichTextDocument,
  type TryActionKind,
  type WorkflowNode,
  type WorkflowNodeKind,
} from "@/lib/zhiying/workflow-model";
import { nodeKindMeta } from "./canvas-types";
import { readScriptContent, scriptProgress } from "@/lib/zhiying/script-storyboard";
import { nodeTimeline } from "@/components/canvas/script/smart-clip/film-timeline-store";
import { timelineDuration } from "@/components/canvas/script/smart-clip/timeline-model";
import {
  DraftVideoResultPreview,
  ImageContentPreview,
  resolveAudioSrc,
  resolveImageAssets,
  resolveVideoSrc,
  VideoContentPreview,
} from "./workflow-node-media-preview";
import { AudioContentPreview } from "./audio-content-preview";
import { ConfigNodeBody } from "./config-node-body";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";

export function RichTextPreview({ document }: { document: RichTextDocument }) {
  return (
    <div
      className="markdown-content max-h-full overflow-auto text-[14px] leading-[1.8] text-ink [&_h1]:mb-[0.5em] [&_h1]:text-[1.5em] [&_h1]:font-bold [&_h1]:leading-tight [&_h2]:mb-[0.5em] [&_h2]:text-[1.25em] [&_h2]:font-semibold [&_h2]:leading-tight [&_h3]:mb-[0.5em] [&_h3]:text-[1.1em] [&_h3]:font-semibold [&_h3]:leading-tight [&_p]:mb-[0.5em] [&_p:last-child]:mb-0 [&_ul]:my-[0.5em] [&_ul]:list-disc [&_ul]:pl-[1.5em] [&_ol]:my-[0.5em] [&_ol]:list-decimal [&_ol]:pl-[1.5em] [&_li]:my-[0.15em] [&_hr]:my-[0.75em] [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-line-strong"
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
      return <p key={key} className="whitespace-pre-wrap break-words">{children?.length ? children : " "}</p>;
    case "heading": {
      const level = typeof node.attrs?.level === "number" ? node.attrs.level : 1;
      const className = level === 1 ? "text-[1.5em] font-bold leading-tight" : level === 2 ? "text-[1.25em] font-semibold leading-tight" : "text-[1.1em] font-semibold leading-tight";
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
      return <blockquote key={key} className="border-l-2 border-line-strong pl-3 text-[#c4c4c4]">{children}</blockquote>;
    case "codeBlock":
      return <pre key={key} className="overflow-x-auto rounded-md bg-[#101010] px-3 py-2 font-mono text-[12px] leading-[1.6] text-[#d4d4d4]"><code>{children}</code></pre>;
    case "horizontalRule":
      return <hr key={key} className="my-[0.75em] border-0 border-t border-line-strong" />;
    default:
      return <Fragment key={key}>{children}</Fragment>;
  }
}

function renderRichTextPreviewText(node: JSONContent, key: string) {
  let content: ReactNode = node.text ?? "";
  for (const mark of node.marks ?? []) {
    switch (mark.type) {
      case "bold": content = <strong>{content}</strong>; break;
      case "italic": content = <em>{content}</em>; break;
      case "strike": content = <s>{content}</s>; break;
      case "code": content = <code className="rounded bg-surface-node px-1 font-mono text-[0.9em]">{content}</code>; break;
      case "highlight": {
        const color = typeof mark.attrs?.color === "string" ? mark.attrs.color : "rgba(250,204,21,.35)";
        content = <mark className="rounded px-0.5 text-inherit" style={{ backgroundColor: color }}>{content}</mark>;
        break;
      }
      default: break;
    }
  }
  return <span key={key}>{content}</span>;
}

export function renderMiniPreview(
  node: WorkflowNode,
  template: ReturnType<typeof getWorkflowNodeTemplate>,
  onTryAction: (action: TryActionKind) => void,
  onMediaDimensions?: (width: number, height: number) => void,
  configInputs?: ComposerReferenceCard[],
) {
  const previewText = node.content?.kind === "text" ? getTextContentPlainText(node.content) || node.preview.text : node.preview.text;
  const imageAssets = resolveImageAssets(node);
  const imageSrcs = imageAssets.map((asset) => asset.url).filter(Boolean);
  const videoSrc = resolveVideoSrc(node);
  const audioSrc = resolveAudioSrc(node);

  const hasContent = (() => {
    if (node.kind === "image") return imageSrcs.length > 0;
    if (node.kind === "video") return Boolean(videoSrc);
    if (node.kind === "audio") return Boolean(audioSrc);
    const c = node.content;
    if (!c) return (node.preview.assets?.length ?? 0) > 0;
    if (c.kind === "text") return !!(getTextContentPlainText(c).trim());
    return !!(node.preview.assets?.length || previewText);
  })();

  // 生成配置节点：卡面即生成器（D1），不走空态/媒体分派。
  if (node.kind === "config") {
    return <ConfigNodeBody node={node} inputs={configInputs ?? []} />;
  }

  if (node.kind === "text" && node.config?.textEditorOpened === true && !hasContent) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-3 bg-surface-app px-6 py-5 text-center">
        <FileText className="size-10 text-ink/10" aria-hidden="true" />
        <p className="text-[14px] leading-[1.8] text-ink-muted">请编写内容，开始你的创作。</p>
      </div>
    );
  }

  if (node.kind === "text" && hasContent) {
    return (
      <div className="size-full overflow-hidden bg-surface-app px-6 py-5 text-left" data-rich-text-preview>
        {node.content?.kind === "text" && node.content.document
          ? <RichTextPreview document={node.content.document} />
          : <p className="whitespace-pre-wrap break-words text-[14px] leading-[1.8] text-ink">{previewText}</p>}
      </div>
    );
  }

  // script 节点进度缩略带：每镜一个 8px 方格（黄=stale 场，优先于首帧 /
  // 绿=已有首帧 / 蓝=拆镜进行中（节点级 status，单镜生成态不在 content 里）/ 灰=未生成）。
  if (node.kind === "script") {
    const script = readScriptContent(node);
    if (script.scenes.length === 0) {
      // 0 镜空态：不走模板渐变 fallback，直接引导去写剧本（双击=打开详情抽屉，已是节点卡既有交互）。
      const ScriptIcon = nodeKindMeta.script.icon;
      return (
        <div className="flex size-full flex-col items-center justify-center gap-2 bg-surface-app px-6 py-5 text-center" data-script-empty-preview>
          <ScriptIcon className="size-8 text-ink/10" aria-hidden="true" />
          <p className="text-[13px] font-medium text-ink-muted">打开编写剧本</p>
          <p className="text-[11px] text-ink-floor">双击节点开始编写</p>
        </div>
      );
    }
    const progress = scriptProgress(script);
    return (
      <div className="size-full overflow-hidden bg-surface-deep p-2.5" data-script-progress-band>
        <div className="flex flex-wrap gap-1">
          {script.scenes.flatMap((scene) => scene.shots.map((shot) => {
            // stale 场即使已有首帧也显黄：正文已改，旧首帧不再可信。
            const state = scene.stale ? "正文已改待重拆" : shot.firstFrameNodeId ? "已有首帧" : node.status === "generating" ? "拆镜进行中" : "未生成";
            return (
              <span
                key={shot.id}
                title={`镜 ${shot.number}：${state}`}
                className={`size-2 rounded-[2px] ${scene.stale ? "bg-accent-warning" : shot.firstFrameNodeId ? "bg-accent-success" : node.status === "generating" ? "bg-accent-info/70" : "bg-ink/15"}`}
              />
            );
          }))}
        </div>
        <p className="mt-1.5 text-[11px] font-semibold tabular-nums text-ink-muted">{progress.withFirstFrame}/{progress.total}</p>
      </div>
    );
  }

  // 成片节点（smart-clip）= 一条剪辑时间线：卡内缩略显示轨/clip 数与时长，双击进剪辑页签。
  if (node.kind === "smart-clip") {
    const timeline = nodeTimeline(node);
    const clipCount = timeline?.tracks.reduce((sum, track) => sum + track.clips.length, 0) ?? 0;
    const kindTint = nodeKindMeta["smart-clip"].preview;
    return (
      <div className={`flex size-full flex-col justify-between bg-gradient-to-br p-2.5 ${kindTint}`} data-smart-clip-preview>
        <div className="flex items-center gap-1.5">
          <span className="grid size-6 place-items-center rounded-md border border-line-soft bg-surface-node text-ink-muted"><Film className="size-3.5" /></span>
          <span className="text-[11px] font-semibold text-ink">成片时间线</span>
        </div>
        {timeline && clipCount > 0 ? (
          <div className="space-y-1">
            <div className="flex h-4 items-end gap-0.5" aria-hidden>
              {timeline.tracks.flatMap((track) => track.clips.slice(0, 6).map((clip) => (
                <span key={clip.id} className={`h-3 min-w-2 flex-1 rounded-[2px] ${track.kind === "video" ? "bg-accent-info/50" : track.kind === "audio" ? "bg-accent-success/50" : "bg-accent-warning/50"}`} />
              )))}
            </div>
            <p className="text-[10px] tabular-nums text-ink-floor">{timeline.tracks.length} 轨 · {clipCount} clip · {timelineDuration(timeline).toFixed(1)}s</p>
          </div>
        ) : (
          <p className="text-[10px] leading-4 text-ink-floor">双击打开剪辑页签，从故事板或资产板装配时间线</p>
        )}
      </div>
    );
  }

  if (node.kind === "comfyui") {
    const content = node.content?.kind === "comfyui" ? node.content : undefined;
    const workflowName = content?.workflowName || "未选择工作流";
    const outputKind = content?.outputKind === "video" ? "视频" : content?.outputKind === "audio" ? "音频" : "图片";
    const inputCount = content?.inputCount ?? 0;
    return (
      <div className="flex size-full flex-col justify-between bg-surface-deep p-3" data-comfyui-preview>
        <div className="flex items-start justify-between gap-2">
          <span className="flex items-center gap-2 text-[12px] font-semibold text-ink"><span className="grid size-7 place-items-center rounded-lg border border-line-soft bg-surface-node text-ink-muted"><WorkflowIcon className="size-4" /></span>ComfyUI 工作流</span>
          <span className={`size-2 rounded-full ${content?.status === "success" ? "bg-accent-success" : content?.status === "error" ? "bg-accent-danger" : content?.status ? "bg-accent-warning" : "bg-ink/20"}`} title={content?.status || "未配置"} />
        </div>
        <div className="rounded-lg border border-line-soft bg-surface-node px-2.5 py-2">
          <p className="truncate text-[12px] font-medium text-ink">{workflowName}</p>
          <p className="mt-1 text-[10px] text-ink-floor">{content?.workflowSource === "imported" ? "已导入 JSON" : content?.workflowSource === "recent" ? "最近使用" : content?.workflowId ? "已保存工作流" : "在 Composer 中选择或导入"}</p>
        </div>
        <div className="flex items-center justify-between text-[10px] text-ink-floor"><span>{inputCount} 个参数</span><span>输出 · {outputKind}</span></div>
      </div>
    );
  }

  if (node.kind === "image" && imageAssets.length > 0) {
    const c = node.content?.kind === "image" ? node.content : null;
    return (
      <ImageContentPreview
        assets={imageAssets}
        assetIds={c?.assetIds}
        nodeId={node.id}
        selectedIndex={c?.selectedIndex}
        onSelectIndex={(index) => window.dispatchEvent(new CustomEvent("zhiying:node-set-primary", { detail: { nodeId: node.id, index } }))}
        onMediaDimensions={onMediaDimensions}
      />
    );
  }
  if (node.kind === "video" && videoSrc) {
    const content = node.content?.kind === "video" ? node.content : undefined;
    const preview = <VideoContentPreview src={videoSrc} poster={content?.thumbnailUrl} onVideoDimensions={onMediaDimensions} />;
    if (!content?.draft) return preview;
    return <DraftVideoResultPreview nodeId={node.id}>{preview}</DraftVideoResultPreview>;
  }
  if (node.kind === "audio" && audioSrc) {
    return <AudioContentPreview src={audioSrc} />;
  }

  if (!hasContent && template && template.tryActions.length > 0) {
    const tryIcons: Record<TryActionKind, ComponentType<{ className?: string }>> = {
      "open-text-editor": FileText,
      "create-video": Film,
      "create-image": ImageIcon,
      "create-audio": Volume2,
      "audio-to-video": Film,
      "open-composer": ImageIcon,
      "upload-media": Upload,
    };
    const TypeIcon = node.kind === "audio" ? Music : nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">]?.icon;
    const isTextEmpty = node.kind === "text";
    const kindTint = nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">]?.preview ?? "from-surface-node to-surface-deep";
    const hoverBg = isTextEmpty ? "hover:bg-surface-hover" : "hover:bg-surface-hover";
    return (
      <div className={`relative flex size-full flex-col ${isTextEmpty ? "bg-surface-toolbar p-6 pb-5" : `bg-gradient-to-br p-2.5 pb-2 ${kindTint}`}`} data-node-empty-preview>
        <div className="flex flex-1 items-center justify-center">
          {TypeIcon ? (
            isTextEmpty ? (
              <TypeIcon className="size-12 text-ink/10" />
            ) : (
              <span className="grid size-12 place-items-center rounded-2xl border border-white/10 bg-white/5">
                <TypeIcon className="size-5 text-white/45" />
              </span>
            )
          ) : null}
        </div>
        <div>
          <span className={isTextEmpty ? "text-[14px] text-ink-muted" : "text-[10px] text-ink-floor"}>尝试：</span>
          <div className={isTextEmpty ? "mt-2 space-y-2" : "mt-0.5 space-y-0.5"}>
            {template.tryActions.map((action) => {
              const ActionIcon = tryIcons[action.action] ?? ImageIcon;
              return (
                <button key={action.label} type="button" className={`flex items-center gap-2 text-left transition-colors duration-150 ${isTextEmpty ? `min-h-9 w-full rounded-lg px-3 ${hoverBg}` : `w-full gap-1.5 rounded px-0.5 py-0.5 ${hoverBg}`}`} onClick={(e) => { e.stopPropagation(); onTryAction(action.action); }}>
                  <ActionIcon className={isTextEmpty ? "size-4 shrink-0 text-ink" : "size-3 shrink-0 text-white/40"} />
                  <span className={isTextEmpty ? "text-[14px] font-medium text-ink" : "text-[11px] font-medium text-ink-muted"}>{action.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (!hasContent) {
    const TypeIcon = node.kind === "audio" ? Music : node.kind === "video" ? Film : node.kind === "image" ? ImageIcon : FileText;
    const kindTint = nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">]?.preview ?? "from-surface-node to-surface-deep";
    return (
      <div className={`relative grid size-full place-items-center overflow-hidden bg-gradient-to-br text-white/40 ${kindTint}`} data-node-empty-icon>
        <span className="grid size-12 place-items-center rounded-2xl border border-white/10 bg-white/5">
          <TypeIcon className="size-5" />
        </span>
      </div>
    );
  }

  if (node.preview.kind === "image-grid") {
    return (
      <div className="grid size-full grid-cols-3 gap-1 bg-surface-deep p-1">
        {[0, 1, 2].map((index) => (
          <div key={index} className={`size-full min-w-0 rounded-[6px] border border-line-soft bg-surface-node ${index === 1 ? "bg-surface-toolbar" : ""}`} />
        ))}
      </div>
    );
  }

  return (
    <div className="flex size-full flex-col justify-between bg-surface-deep p-2.5">
      <p className="line-clamp-3 text-[11px] leading-[17px] text-ink-soft">{previewText ?? node.summary}</p>
      <span className="text-[11px] font-black uppercase tracking-[0.12em] text-ink-floor">{node.preview.caption}</span>
    </div>
  );
}
