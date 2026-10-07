"use client";

import { Fragment, type ComponentType, type ReactNode } from "react";
import type { JSONContent } from "@tiptap/core";
import { FileText, Film, ImageIcon, Music, Upload, Volume2 } from "lucide-react";
import {
  getTextContentPlainText,
  getWorkflowNodeTemplate,
  isWorkflowNodeKind,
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
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";
import { DirectorNodeBody } from "./director-node-body";
import type { DirectorNodeContentReader } from "@/lib/zhiying/director/director-preview";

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
      return <blockquote key={key} className="border-l-2 border-line-strong pl-3 text-ink-muted">{children}</blockquote>;
    case "codeBlock":
      return <pre key={key} className="overflow-x-auto rounded-md bg-surface-deep px-3 py-2 font-mono text-[12px] leading-[1.6] text-ink-soft"><code>{children}</code></pre>;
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

const TRY_ACTION_ICONS: Record<TryActionKind, ComponentType<{ className?: string }>> = {
  "open-text-editor": FileText,
  "create-video": Film,
  "create-image": ImageIcon,
  "create-audio": Volume2,
  "audio-to-video": Film,
  "open-composer": ImageIcon,
  "upload-media": Upload,
};

/** D 统一空态：所有 kind 同一语法——中性 kind 图标 + 可选引导语 + 至多 3 条
 *  尝试项（13px），无 kind 渐变底。mid/far 缩放档由
 *  [data-canvas-zoom-tier] CSS 把尝试项收成纯图标。 */
function NodeEmptyState({
  node,
  actions,
  onTryAction,
  hint,
}: {
  node: WorkflowNode;
  actions: readonly { label: string; action: TryActionKind }[];
  onTryAction: (action: TryActionKind) => void;
  hint?: string;
}) {
  const Icon = node.kind === "audio" ? Music : (nodeKindMeta[node.kind]?.icon ?? FileText);
  return (
    <div className="flex size-full flex-col items-center justify-center gap-3 bg-surface-app px-5 py-4" data-node-empty>
      <Icon className="size-10 shrink-0 text-ink/10" aria-hidden="true" />
      {hint ? <p className="text-center text-[13px] leading-5 text-ink-muted">{hint}</p> : null}
      {actions.length > 0 ? (
        <div className="flex w-full max-w-[230px] flex-col gap-0.5" data-node-empty-actions>
          {actions.slice(0, 3).map((action) => {
            const ActionIcon = TRY_ACTION_ICONS[action.action] ?? ImageIcon;
            return (
              <button
                key={action.label}
                type="button"
                className="flex min-h-8 items-center gap-2 rounded-lg px-2.5 text-left transition-colors hover:bg-surface-hover"
                onClick={(e) => { e.stopPropagation(); onTryAction(action.action); }}
              >
                <ActionIcon className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
                <span className="truncate text-[13px] text-ink">{action.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * 节点内容渲染扩展点（shared-foundation 契约 §4）：本文件内建的 9 个 kind 由
 * renderMiniPreview 既有分支渲染；其余白名单 kind 的叶子组件由节点批次在
 * 自有 nodes/ 目录实现、由整合任务登记进本表。未登记的白名单 kind 一律落
 * UnimplementedNodePreview 兜底（类型名 + 未实现提示），不抛错、不空白。
 */
export interface WorkflowNodeLeafProps {
  node: WorkflowNode; onTryAction: (action: TryActionKind) => void;
  onMediaDimensions?: (width: number, height: number) => void; projectId?: string;
}

export const workflowNodeLeafRenderers: Partial<Record<WorkflowNodeKind, ComponentType<WorkflowNodeLeafProps>>> = {};

/** 有内建预览分支的 kind（renderMiniPreview 上方各 if 分支）。 */
const BUILTIN_PREVIEW_KINDS: ReadonlySet<WorkflowNodeKind> = new Set(["character", "scene", "director", "image", "video", "script", "text", "audio", "smart-clip"]);

/** 未实现 kind 的统一兜底：类型名 + 未实现提示。 */
function UnimplementedNodePreview({ node }: { node: WorkflowNode }) {
  const meta = isWorkflowNodeKind(node.kind) ? nodeKindMeta[node.kind] : undefined;
  const Icon = meta?.icon ?? FileText;
  return (
    <div className="flex size-full flex-col items-center justify-center gap-2 bg-surface-app px-4 py-3" data-node-unimplemented>
      <Icon className="size-8 shrink-0 text-ink/15" aria-hidden="true" />
      <p className="text-center text-[12px] leading-5 text-ink-muted">{meta?.label ?? node.kind} · 内容预览未实现</p>
    </div>
  );
}

export function renderMiniPreview(
  node: WorkflowNode,
  template: ReturnType<typeof getWorkflowNodeTemplate>,
  onTryAction: (action: TryActionKind) => void,
  onMediaDimensions?: (width: number, height: number) => void,
  directorEntry?: { onOpen: () => void; readNodeContent?: DirectorNodeContentReader },
  projectId?: string,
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

  // 3D 预演台：卡面整体是缩略图面板，点击缩略图进全屏 workbench（3D-B）。
  if (node.kind === "director" && directorEntry) return <DirectorNodeBody node={node} entry={directorEntry} />;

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
      // 0 镜空态：走统一空态语法 + 剧本引导语（双击=打开详情抽屉，节点卡既有交互）。
      return <NodeEmptyState node={node} actions={[]} onTryAction={onTryAction} hint="双击节点开始编写剧本" />;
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
    return (
      <div className="flex size-full flex-col justify-between bg-surface-app p-2.5" data-smart-clip-preview>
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

  if (node.kind === "image" && imageAssets.length > 0) {
    const c = node.content?.kind === "image" ? node.content : null;
    return (
      <ImageContentPreview
        assets={imageAssets}
        assetIds={c?.assetIds}
        projectId={projectId}
        nodeId={node.id}
        selectedIndex={c?.selectedIndex}
        onSelectIndex={(index) => window.dispatchEvent(new CustomEvent("zhiying:node-set-primary", { detail: { nodeId: node.id, index } }))}
        onMediaDimensions={onMediaDimensions}
      />
    );
  }
  if (node.kind === "video" && videoSrc) {
    const content = node.content?.kind === "video" ? node.content : undefined;
    const preview = <VideoContentPreview src={videoSrc} poster={content?.thumbnailUrl} projectId={projectId} assetId={content?.assetIds?.[0]} onVideoDimensions={onMediaDimensions} />;
    if (!content?.draft) return preview;
    return <DraftVideoResultPreview nodeId={node.id}>{preview}</DraftVideoResultPreview>;
  }
  if (node.kind === "audio" && audioSrc) {
    const content = node.content?.kind === "audio" ? node.content : undefined;
    return <AudioContentPreview src={audioSrc} projectId={projectId} assetId={content?.assetIds?.[0]} />;
  }

  // 角色卡封面：造型工作室设定图（preview.assets 由保存/重签写入）；无图回落文字摘要。
  if (node.kind === "character" && imageSrcs.length > 0) {
    const profile = node.content?.kind === "character" ? node.content.profile : null;
    return (
      <div className="relative size-full overflow-hidden bg-surface-deep" data-character-cover>
        <DeliveryImage src={imageSrcs[0]} assetId={profile?.previewAssetId} projectId={projectId} alt={profile?.name || node.title} className="size-full object-cover" />
        <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pb-1 pt-4 text-[11px] font-semibold text-white">
          {profile?.name || node.title}
        </span>
      </div>
    );
  }

  // 角色/场景无封面图时按 content.profile 出领域摘要；无档案则是诚实空态——
  // 不再用模板 image-grid 假占位或营销 caption 冒充内容（K 节点 kind 卫生）。
  if (node.kind === "scene" || node.kind === "character") {
    const content = node.content;
    const summary = content?.kind === "scene"
      ? [content.profile.location, content.profile.timeOfDay, content.profile.lighting, content.profile.mood].filter(Boolean).join(" · ")
      : content?.kind === "character"
        ? [content.profile.name, content.profile.appearance, content.profile.personality, content.profile.voiceRef].filter(Boolean).join(" · ")
        : "";
    if (!summary) {
      return <NodeEmptyState node={node} actions={template?.tryActions ?? []} onTryAction={onTryAction} />;
    }
    return (
      <div className="flex size-full flex-col justify-between bg-surface-deep p-2.5" data-profile-summary>
        <p className="line-clamp-3 text-[11px] leading-[17px] text-ink-soft">{summary}</p>
        <span className="text-[11px] font-black uppercase tracking-[0.12em] text-ink-floor">{nodeKindMeta[node.kind].label}</span>
      </div>
    );
  }

  // 扩展点分发：白名单内但无内建分支的 kind（影策对齐新增 14 种）查叶子注册表，
  // 未登记落 UnimplementedNodePreview；退役 kind 不进此路径，维持原有通用兜底。
  const Leaf = isWorkflowNodeKind(node.kind) && !BUILTIN_PREVIEW_KINDS.has(node.kind)
    ? workflowNodeLeafRenderers[node.kind] ?? UnimplementedNodePreview : null;
  if (Leaf) return <Leaf node={node} onTryAction={onTryAction} onMediaDimensions={onMediaDimensions} projectId={projectId} />;

  if (!hasContent) {
    return <NodeEmptyState node={node} actions={template?.tryActions ?? []} onTryAction={onTryAction} />;
  }

  return (
    <div className="flex size-full flex-col justify-between bg-surface-deep p-2.5">
      <p className="line-clamp-3 text-[11px] leading-[17px] text-ink-soft">{previewText ?? node.summary}</p>
      <span className="text-[11px] font-black uppercase tracking-[0.12em] text-ink-floor">{node.preview.caption}</span>
    </div>
  );
}
