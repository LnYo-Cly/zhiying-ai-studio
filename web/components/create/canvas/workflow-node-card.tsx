"use client";

import { memo, useState } from "react";
import { Box, Lock, TriangleAlert } from "lucide-react";
import { MediaLightbox } from "./media-lightbox";
import { NodeGeneratingShimmer } from "./node-generating-shimmer";
import { InpaintOverlay } from "./inpaint-overlay";

import { RichTextEditor } from "@/components/canvas/rich-text-editor";
import { getRichTextDocument, getTextContentPlainText, getWorkflowNodeTemplate, type RichTextDocument, type TryActionKind, type WorkflowNode, type WorkflowNodeId, type WorkflowNodeKind, type WorkflowPortSide } from "@/lib/zhiying/workflow-model";
import { nodeKindMeta, type ConnectionDraft } from "./canvas-types";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";
import { PortButton } from "./workflow-port-button";
import { NodeTitleDisplay, TextNodeContentToolbar, TextNodeResizeHandle, MediaNodeContentToolbar } from "./workflow-node-card-header";
import { WorkflowNodeErrorOverlay } from "./workflow-node-error-overlay";
import { renderMiniPreview } from "./workflow-node-preview";
import { isInteractiveElement, nodeHasPort } from "./canvas-utils";
import { collectNodeMedia, downloadMediaItems } from "@/lib/zhiying/node-media-export";
import { TIMELINE_OPEN_EVENT } from "./film-workspace-surface";

/** 有内容的图片/视频节点标题 meta：分辨率（LibTV §四.12/截图12）。 */
function titleMeta(node: WorkflowNode): string | undefined {
  const content = node.content;
  return content && (content.kind === "image" || content.kind === "video") && content.width && content.height
    ? `${content.width}×${content.height}`
    : undefined;
}

function WorkflowNodeCardImpl({
  node, dragDraft, multiDragDraft,
  selected,
  highlighted,
  refPickable,
  connectionDraft,
  inputConnectable,
  outputConnectable,
  configInputs,
  canvasZoom,
  editing = false,
  onSelect,
  onFocusAgent,
  onOpenDirector,
  onDownloadText,
  onPortClick,
  onPortPointerDown,
  onDragStart,
  onResizeStart,
  onTryAction,
  onMediaDimensions,
  onTitleRename,
  onStartInlineEdit,
  onInlineContentChange,
  onCloseInlineEdit,
  onExpandInlineEdit,
}: {
  node: WorkflowNode;
  dragDraft?: { nodeId: string | null } | null; multiDragDraft?: { ids?: string[] } | null;
  selected: boolean;
  highlighted: boolean;
  /** I3 引用拾取三态：仅 mode-reference-pick 激活期由节点层挂载；
   *  0=不可引用 / 1=可引用 / connected=已连——光标见 globals.css 模式段。 */
  refPickable?: "0" | "1" | "connected";
  connectionDraft: ConnectionDraft | null;
  inputConnectable: boolean;
  outputConnectable: boolean;
  /** 生成配置节点卡体的上游输入（仅 kind==="config" 时由 node-layer 计算注入）。 */
  configInputs?: ComposerReferenceCard[];
  canvasZoom: number;
  /** LibTV §11.9: when set, the text node renders the inline TipTap editor and
   * floating toolbar instead of its regular preview body. */
  editing?: boolean;
  onSelect: (nodeId: WorkflowNodeId, additive?: boolean) => void;
  onFocusAgent: (nodeId: WorkflowNodeId) => void;
  onOpenDirector?: (nodeId: WorkflowNodeId) => void;
  onDownloadText?: (node: WorkflowNode) => void;
  onPortClick: (nodeId: WorkflowNodeId, side: WorkflowPortSide) => void;
  onPortPointerDown: (nodeId: WorkflowNodeId, side: WorkflowPortSide, event: React.PointerEvent<HTMLButtonElement>) => void;
  onDragStart: (nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLElement>) => void;
  onResizeStart: (nodeId: WorkflowNodeId, event: React.PointerEvent<HTMLButtonElement>) => void;
  onTryAction: (action: TryActionKind, nodeId: WorkflowNodeId) => void;
  /** 图片内容加载后按真实宽高比适配节点高度（宽 350 基准）。 */
  onMediaDimensions?: (nodeId: WorkflowNodeId, width: number, height: number) => void;
  onTitleRename: (nodeId: WorkflowNodeId, title: string) => void;
  /** LibTV §11.9 inline TipTap editor hooks. Only used when `editing` is true
   * on a text node. */
  onStartInlineEdit?: (nodeId: WorkflowNodeId) => void;
  onInlineContentChange?: (nodeId: WorkflowNodeId, document: RichTextDocument) => void;
  onCloseInlineEdit?: () => void;
  onExpandInlineEdit?: (nodeId: WorkflowNodeId) => void;
}) {
  const [lightbox, setLightbox] = useState<{ src: string; kind: "image" | "video" } | null>(null);
  const [inpaintOpen, setInpaintOpen] = useState(false);
  const template = getWorkflowNodeTemplate(node.kind as Exclude<WorkflowNodeKind, "start" | "end">);
  if (!template) return null;

  const meta = nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">];
  const isGenerating = node.status === "generating";
  const isError = node.status === "error";
  const isTextNode = node.kind === "text";
  const hasTextContent = isTextNode && Boolean(getTextContentPlainText(node.content?.kind === "text" ? node.content : undefined).trim());
  const hasMediaContent = (() => {
    const c = node.content;
    if (node.kind === "image") return Boolean((c?.kind === "image" && (c.url || c.base64 || c.urls?.length)) || node.preview.assets?.length);
    if (node.kind === "video") return Boolean((c?.kind === "video" && c.videoUrl) || node.preview.assets?.length);
    return false;
  })();
  const rawGenerationProgress = node.content && "progress" in node.content ? node.content.progress : null;
  const generationStage = node.content && "status" in node.content && typeof node.content.status === "string" ? node.content.status : null;
  const generationProgress = typeof rawGenerationProgress === "number" ? Math.max(0, Math.min(100, Math.round(rawGenerationProgress))) : null;

  const dragging = dragDraft?.nodeId === node.id || (multiDragDraft?.ids?.includes(node.id) ?? false);
  // 图即卡：有内容的媒体节点未选中/未高亮/非 error 时剥掉卡面 chrome，
  // 媒体 object-cover 直接撑满圆角轮廓（对齐参照件的透明底媒体节点）。
  const mediaBare = hasMediaContent && !selected && !highlighted && !isError;
  const shellClass = selected
    ? `z-30 ${meta.selected}${dragging ? " cursor-grabbing" : ""}`
    : highlighted
      ? "z-20 border-accent-info ring-2 ring-inset ring-accent-info/35 shadow-[0_0_0_1px_color-mix(in_oklab,var(--color-accent-info)_28%,transparent)]"
      : `z-10 ${mediaBare ? "border-transparent bg-transparent" : meta.shell}`;

  // LibTV §11.9: the 80px port hit areas remain interactive, but their visual
  // plus only appears for a selected node, an active connection, or while the
  // pointer is inside that individual port's hit area.
  const showPorts = selected || Boolean(connectionDraft);

  // 双击/工具条「展开」共用的查看器入口：取卡内真实媒体元素的 src；
  // 无媒体元素（如加载中/损坏）返回 false，调用方自行回退。
  function openMediaLightbox(): boolean {
    const media = document.querySelector(`[data-node-id="${node.id}"] video, [data-node-id="${node.id}"] img`) as HTMLVideoElement | HTMLImageElement | null;
    const src = media instanceof HTMLVideoElement ? (media.currentSrc || media.src) : media?.getAttribute("src") || "";
    if (!src) return false;
    setLightbox({ src, kind: media instanceof HTMLVideoElement ? "video" : "image" });
    return true;
  }

  return (
    <div
      className="group/node select-none"
      style={{ position: "absolute", left: 0, top: 0, width: node.box.width, height: node.box.height, transform: `translate3d(${node.box.x}px, ${node.box.y}px, 0)`, willChange: selected ? "transform" : undefined, contain: "layout style" }}
      data-node-card
      data-node-id={node.id} data-selected={selected} data-ref-pickable={refPickable}
      onPointerDown={(event) => onDragStart(node.id, event)}
      onClick={(event) => { if (!isInteractiveElement(event.target)) onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey); }}
    >
      {/* ── External title (floats 24px above card) ──
          LibTV §11.9: the title chrome only carries a grey node-kind icon and
          the title text (no @ drag handle, no colored icon background). The
          icon uses a neutral grey chip so the title reads as a label, not a
          badge. Two layers keep things zoom-stable: an outer world-space
          anchor pinned to the node's top edge, and an inner counter-scaled
          bar (scale(1/zoom), origin top-left) so icon + title + indicators
          never drift apart. */}
      <div className="absolute left-0 overflow-visible" style={{ top: -24, width: node.box.width }} aria-label={`节点标题 ${node.title}`}>
        <div
          className="flex items-center gap-1 px-0.5 opacity-0 transition-opacity duration-150 group-hover/node:opacity-100 group-data-[selected=true]/node:opacity-100 focus-within:opacity-100"
          style={{ transform: `scale(${1 / canvasZoom})`, transformOrigin: "left center", whiteSpace: "nowrap", maxWidth: `${Math.round(node.box.width * canvasZoom)}px` }}
        >
          <meta.icon className="size-[14px] shrink-0 text-ink-muted" />
          <NodeTitleDisplay nodeId={node.id} title={node.title} onRename={onTitleRename} canvasZoom={canvasZoom} meta={titleMeta(node)} />
          {node.locked ? <span className="ml-0.5 shrink-0" title="已锁定（右键解锁）" aria-label="已锁定"><Lock className="size-3 text-ink-floor" aria-hidden="true" /></span> : null}
          {isGenerating && (
            <span className="size-2.5 shrink-0 animate-spin rounded-full border border-line border-t-ink-soft" />
          )}
          {isError && <TriangleAlert className="size-3.5 shrink-0 text-accent-danger" aria-label="生成失败" />}
        </div>
      </div>

      {/* ── Card body ── */}
      <article
        className={`relative overflow-hidden rounded-[20px] border-2 transition-shadow duration-150 ${shellClass} ${isError ? "!border-accent-danger/60" : ""} ${editing && isTextNode ? "!bg-surface-app" : ""}`}
        style={{ width: node.box.width, height: node.box.height }}
        role="group"
        tabIndex={0}
        aria-label={node.title}
        data-selected={selected}
        onClick={(e) => { if (!(e.target as HTMLElement).closest("button,input,textarea")) onSelect(node.id); }}
        onDoubleClick={(e) => {
          // LibTV §11.9: double-click enters inline TipTap editing for text
          // nodes. Filter interactive surfaces (buttons, inputs, ports,
          // toolbar, composer, etc.) so a stray double-click on a control
          // never whisks the user into the editor.
          const interactive = (e.target as HTMLElement).closest(
            "button, input, textarea, a, [data-workflow-port], [data-node-floating-ui], [data-rich-text-toolbar], [data-rich-text-inline-editor], [data-node-local-composer], [data-quick-connect-panel], [role=\"toolbar\"]",
          );
          if (interactive) return;
          e.stopPropagation();
          if (node.kind === "text") {
            onStartInlineEdit?.(node.id);
          } else if (node.kind === "smart-clip") {
            // 成片节点 = 剪辑时间线：双击打开工作区剪辑页签（不走 Agent 指令）。
            window.dispatchEvent(new CustomEvent(TIMELINE_OPEN_EVENT, { detail: { nodeId: node.id } }));
          } else if (hasMediaContent && (node.kind === "image" || node.kind === "video")) {
            // C4：有内容的媒体节点双击=大图/播放查看器；取不到媒体元素时回退 Agent 聚焦。
            if (!openMediaLightbox()) onFocusAgent(node.id);
          } else {
            onFocusAgent(node.id);
          }
        }}
        onKeyDown={(e) => {
          // 卡内交互子元素的 Enter/Space 要留给原生 click 合成——祖先 preventDefault
          // 会吞掉按钮激活；只对卡片本体（非交互目标）做「按键=选中」。
          if (isInteractiveElement(e.target)) return;
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(node.id); }
        }}
      >
        {/* Content fills full card. While inline-editing a text node we hide
            the preview body — the TipTap editor + toolbar are rendered as a
            sibling of the article below, so the toolbar can escape the
            article's `overflow-hidden` rounded clip. */}
        {editing && node.kind === "text" ? null : (
          <div className="size-full overflow-hidden">
            {renderMiniPreview(node, template, (action) => onTryAction(action, node.id), onMediaDimensions ? (w, h) => onMediaDimensions(node.id, w, h) : undefined, configInputs)}
          </div>
        )}

        {/* Generating shimmer（图片/视频/音频/文本共用，见 node-generating-shimmer） */}
        {isGenerating && (
          <NodeGeneratingShimmer
            nodeId={node.id}
            kind={node.kind === "video" ? "video" : node.kind === "audio" ? "audio" : node.kind === "text" ? "text" : "image"}
            progress={generationProgress}
            stage={generationStage}
            hasContent={hasMediaContent || hasTextContent}
          />
        )}

        {/* Error overlay */}
        {isError ? <WorkflowNodeErrorOverlay nodeId={node.id} errorDetails={node.errorDetails} /> : null}

        {/* Director button：仅导演台节点显示（此前 stage 丢了 director-only 条件，
            一度变成每个节点右上角常驻——普通文本/图片节点与 3D 导演台无语义关联）。 */}
        {onOpenDirector && node.kind === "director" ? (
          <button type="button" className="absolute right-1.5 top-1.5 z-20 grid size-6 place-items-center rounded-md bg-surface-hover/80 text-ink-muted hover:bg-surface-hover hover:text-ink" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onOpenDirector(node.id); }} aria-label="打开 3D 导演台" title="3D 导演台">
            <Box className="size-3.5" />
          </button>
        ) : null}

        {/* LibTV §11.9: the fixed bottom-right + shortcut has been removed.
            Adding follow-up nodes happens through the port drag → quick
            connect panel, the canvas double-click menu, or the toolbar 添加节点
            button — same channels LibTV exposes. */}
      </article>

      {/* B10：类型化内容工具条 hover 即显（选中态常显）——与标题按钮同族
          opacity-0 + group-hover/node + group-data-[selected=true]/node，零 React state。 */}
      {hasTextContent && !editing ? (
        <div className="pointer-events-none opacity-0 transition-opacity duration-150 group-hover/node:pointer-events-auto group-hover/node:opacity-100 group-data-[selected=true]/node:pointer-events-auto group-data-[selected=true]/node:opacity-100">
          <TextNodeContentToolbar
            canvasZoom={canvasZoom}
            onDownload={() => onDownloadText?.(node)}
          />
        </div>
      ) : null}

      {hasMediaContent && (node.kind === "image" || node.kind === "video") && !isGenerating ? (
        <div className="pointer-events-none opacity-0 transition-opacity duration-150 group-hover/node:pointer-events-auto group-hover/node:opacity-100 group-data-[selected=true]/node:pointer-events-auto group-data-[selected=true]/node:opacity-100">
        <MediaNodeContentToolbar
          kind={node.kind}
          canvasZoom={canvasZoom}
          onAction={(action) => {
            if (action === "download") {
              void downloadMediaItems(collectNodeMedia(node));
              return;
            }
            if (action === "inpaint") {
              // 局部重绘：打开涂抹弹层（mask 合成+上传后经 zhiying:canvas-inpaint headless 提交）。
              const c = node.content?.kind === "image" ? node.content : null;
              if (c?.assetIds?.length) setInpaintOpen(true);
              return;
            }
            if (action.startsWith("outpaint|")) return void window.dispatchEvent(new CustomEvent("zhiying:canvas-outpaint", { detail: { nodeId: node.id, mode: action.slice(9) } }));
            if (action === "hd" || action === "vary") {
              // 图片编辑（高清/变体）：真编辑链路——以本节点当前图为源图走 edit 路径。
              const content = node.content?.kind === "image" ? node.content : null;
              const sourceAssetId = content?.assetIds?.[0];
              if (sourceAssetId) {
                window.dispatchEvent(new CustomEvent("zhiying:composer-edit", {
                  detail: {
                    nodeId: node.id,
                    preset: action === "hd"
                      ? "提升这张图的分辨率与细节清晰度，保持构图、人物与风格完全不变"
                      : "基于这张图生成一个风格延续的变体，调整光影与细节，保持主体特征",
                    sourceAssetIds: [sourceAssetId],
                  },
                }));
              }
              return;
            }
            if (action === "expand") {
              // requestFullscreen 在 transform 缩放的画布内不可用；改用 portal 查看层。
              openMediaLightbox();
              return;
            }
          }}
        />
        </div>
      ) : null}

      {lightbox ? <MediaLightbox src={lightbox.src} kind={lightbox.kind} onClose={() => setLightbox(null)} /> : null}
      {inpaintOpen ? <InpaintOverlay node={node} onClose={() => setInpaintOpen(false)} /> : null}

      {/* LibTV §11.9 inline TipTap editor overlay. Rendered as a sibling of the
          article (not inside it) so the floating toolbar can escape the
          article's rounded `overflow-hidden` clip and rise above the title. */}
      {editing && node.kind === "text" ? (
        <RichTextEditor
          variant="inline"
          canvasZoom={canvasZoom}
          content={getRichTextDocument(node.content?.kind === "text" ? node.content : undefined)}
          onChange={(document) => onInlineContentChange?.(node.id, document)}
          onEscape={() => onCloseInlineEdit?.()}
          onExpand={() => onExpandInlineEdit?.(node.id)}
        />
      ) : null}

      {selected && isTextNode ? <TextNodeResizeHandle onPointerDown={(event) => onResizeStart(node.id, event)} /> : null}

      {/* ── ⊕ Port buttons ──
          Keep the two-sided port chrome centralized. The current workflow
          model exposes both React Flow sides for every renderable node; do not
          infer one-sided capability from a Composer mode or node kind. */}
      {nodeHasPort(node.kind, "input") ? (
        <PortButton
          nodeId={node.id} side="input"
          active={connectionDraft?.nodeId === node.id && connectionDraft.side === "input"}
          connectable={inputConnectable}
          dimmed={Boolean(connectionDraft) && !inputConnectable && !(connectionDraft?.nodeId === node.id && connectionDraft.side === "input")}
          visible={showPorts} cardHeight={node.box.height} zoom={canvasZoom}
          onPointerDown={(e) => onPortPointerDown(node.id, "input", e)}
          onClick={(e) => { e.stopPropagation(); onPortClick(node.id, "input"); }}
        />
      ) : null}
      {nodeHasPort(node.kind, "output") ? (
        <PortButton
          nodeId={node.id} side="output"
          active={connectionDraft?.nodeId === node.id && connectionDraft.side === "output"}
          connectable={outputConnectable}
          dimmed={Boolean(connectionDraft) && !outputConnectable && !(connectionDraft?.nodeId === node.id && connectionDraft.side === "output")}
          visible={showPorts} cardHeight={node.box.height} zoom={canvasZoom}
          onPointerDown={(e) => onPortPointerDown(node.id, "output", e)}
          onClick={(e) => { e.stopPropagation(); onPortClick(node.id, "output"); }}
        />
      ) : null}
    </div>
  );
}

/**
 * ⊕ port handle — LibTV §11.2/§11.8/§11.9 spec:
 *   - transparent hit area ~80x80 (border-radius 50%), vertically centered on
 *     the port point. The hit area stays pointer-interactive even when the
 *     visual is hidden, so "approach the port" is enough to reveal it.
 *   - visual SVG ~20x20 with --canvas-handle-bg / --canvas-handle-icon colors;
 *   - the visual handle's center follows the pointer inside the hit circle,
 *     clamped so it never leaves the hit area. The follow transition is ~80ms
 *     while the pointer is inside, and ~400ms when it snaps back after leave.
 *   - shown on selection, while a connection draft is active, or while the
 *     pointer is inside that individual hit area;
 *   - legal targets highlight (sky); the drag source keeps the LibTV grey/white
 *     token — no purple selected ring — and illegal targets dim.
 * Sizes are expressed in canvas world units and counter-scaled by 1/zoom so
 * the screen footprint stays stable at every zoom level.
 */

/**
 * 节点级 memo 边界：回调签名全部带 nodeId（Stage 传稳定 handler），node 引用
 * 未变的节点在画布任何重渲时跳过——轮询/流式/banner 不再 O(N) 重渲全部卡片。
 *
 * 裁剪豁免约定（千节点性能 L1）：Stage 按视口 AABB 裁剪渲染列表，但拖拽/
 * 多选拖/resize 中的节点（dragExemptNodeIds）必须保持挂载——拖拽帧路径是
 * use-canvas-gestures 的 DOM 直写（卡片 transform + 邻接边 d 属性），卡片被
 * 裁剪卸载后直写目标消失，拖拽预览会断裂。新加入“写卡片 DOM”的帧路径时
 * 同步维护该豁免集（canvas-workspace-view 的 stageDragExemptIds）。
 */
export const WorkflowNodeCard = memo(WorkflowNodeCardImpl);
