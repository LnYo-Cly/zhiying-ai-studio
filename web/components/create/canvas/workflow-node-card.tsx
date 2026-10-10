"use client";

import { memo, useState } from "react";
import { Lock } from "lucide-react";
import { MediaLightbox } from "./media-lightbox";
import { NodeGeneratingShimmer } from "./node-generating-shimmer";
import { InpaintOverlay } from "./inpaint-overlay";

import { RichTextEditor } from "@/components/canvas/rich-text-editor";
import { getRichTextDocument, getTextContentPlainText, getWorkflowNodeTemplate, type RichTextDocument, type TryActionKind, type WorkflowNode, type WorkflowNodeId, type WorkflowPortSide } from "@/lib/zhiying/workflow-model";
import { nodeKindMeta, type ConnectionDraft } from "./canvas-types";
import { RetiredNodeCard } from "./workflow-node-retired-card";
import { PortButton } from "./workflow-port-button";
import { NodeStatusBadge, NodeTitleDisplay, TextNodeContentToolbar, TextNodeResizeHandle } from "./workflow-node-card-header";
import { MediaNodeContentToolbar } from "./media-node-toolbar";
import { WorkflowNodeErrorOverlay } from "./workflow-node-error-overlay";
import { renderMiniPreview } from "./workflow-node-preview";
import type { DirectorNodeContentReader } from "@/lib/zhiying/director/director-preview";
import { isInteractiveElement, nodeHasPort, type NodeVisualState } from "./canvas-utils";
import { TIMELINE_OPEN_EVENT } from "./film-workspace-surface";
import { refineActionsFor } from "./node-refine-actions";
import { dispatchMediaToolbarAction } from "./node-media-toolbar-actions";

/** 有内容的图片/视频节点标题 meta：分辨率（LibTV §四.12/截图12）。 */
function titleMeta(node: WorkflowNode): string | undefined {
  const content = node.content;
  return content && (content.kind === "image" || content.kind === "video") && content.width && content.height
    ? `${content.width}×${content.height}`
    : undefined;
}

function WorkflowNodeCardImpl({
  node, projectId, dragDraft, multiDragDraft,
  selected,
  visualState,
  refPickable,
  connectionDraft,
  inputConnectable,
  outputConnectable,
  canvasZoom,
  editing = false,
  onSelect,
  onDraftHoverNode,
  onFocusAgent,
  onOpenDirector,
  readNodeContent,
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
  projectId?: string;
  dragDraft?: { nodeId: string | null } | null; multiDragDraft?: { ids?: string[] } | null;
  selected: boolean;
  /** 五态视觉（对齐影策；由节点层 useNodeVisualState 供给）。 */
  visualState: NodeVisualState;
  /** I3 引用拾取三态：仅 mode-reference-pick 激活期由节点层挂载；
   *  0=不可引用 / 1=可引用 / connected=已连——光标见 globals.css 模式段。 */
  refPickable?: "0" | "1" | "connected";
  connectionDraft: ConnectionDraft | null;
  inputConnectable: boolean;
  outputConnectable: boolean;
  canvasZoom: number;
  /** LibTV §11.9: when set, the text node renders the inline TipTap editor and
   * floating toolbar instead of its regular preview body. */
  editing?: boolean;
  onSelect: (nodeId: WorkflowNodeId, additive?: boolean) => void;
  /** 连线起草期间指针进出卡片时上报（target 态来源）。 */
  onDraftHoverNode?: (nodeId: WorkflowNodeId | null) => void;
  onFocusAgent: (nodeId: WorkflowNodeId) => void;
  onOpenDirector?: (nodeId: WorkflowNodeId) => void;
  /** director 卡面缩略图的内容读取器（previewNodeId → 图片 URL）；缺省走空态。 */
  readNodeContent?: DirectorNodeContentReader;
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
  const [hovered, setHovered] = useState(false);
  const template = getWorkflowNodeTemplate(node.kind);
  // 无模板 = 退役 kind（白名单外的未知 kind 已被 isRenderableNode 挡在渲染集外）。
  if (!template) {
    return <RetiredNodeCard node={node} selected={selected} onSelect={onSelect} onDragStart={onDragStart} />;
  }

  const meta = nodeKindMeta[node.kind];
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
  // 图即卡：有内容的媒体节点在 idle 且非 error 时剥掉卡面 chrome（对齐影策透明底媒体节点）。
  const mediaBare = hasMediaContent && visualState === "idle" && !isError;
  const emphasized = visualState === "focus" || visualState === "target" || visualState === "selected";
  const titleActive = emphasized;
  // 外壳色全部走画布 token（--canvas-node-*），hover 阴影与影策一致（hover 即 hoverShadow）。
  const shellStyle: React.CSSProperties = mediaBare
    ? { width: node.box.width, height: node.box.height, background: "transparent", borderColor: "transparent", boxShadow: "none" }
    : {
        width: node.box.width,
        height: node.box.height,
        background: "var(--canvas-node-fill)",
        borderColor: emphasized ? "var(--canvas-node-active-stroke)" : "var(--canvas-node-stroke)",
        boxShadow: emphasized || hovered ? "var(--canvas-node-hover-shadow)" : "var(--canvas-node-shadow)",
      };
  const shellClass = selected
    ? `z-30${dragging ? " cursor-grabbing" : ""}`
    : visualState === "idle"
      ? "z-10"
      : "z-20";
  const badgeStatus = node.kind === "frame"
    ? null
    : isGenerating
      ? "loading"
      : isError
        ? "error"
        : node.status === "success" && (hasMediaContent || hasTextContent)
          ? "success"
          : null;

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
      style={{ position: "absolute", left: 0, top: 0, width: node.box.width, height: node.box.height, transform: `translate3d(${node.box.x}px, ${node.box.y}px, 0)`, willChange: selected ? "transform" : undefined, contain: "layout style", "--node-box-h": `${node.box.height}px` } as React.CSSProperties}
      data-node-card
      data-node-id={node.id} data-selected={selected} data-node-state={visualState} data-ref-pickable={refPickable}
      {...(mediaBare ? { "data-media-bare": "" } : {})}
      onPointerDown={(event) => onDragStart(node.id, event)}
      onPointerEnter={(event) => {
        setHovered(true);
        if (connectionDraft) onDraftHoverNode?.(node.id);
        // 内容工具条贴顶翻转（D）：节点上缘距视口顶不足（头栏 ~56 + 条高 ~58）时
        // 挂 data-media-toolbar-below，globals.css 把文本/媒体工具条翻到节点下方。
        const viewport = event.currentTarget.closest("[data-canvas-viewport]");
        const top = event.currentTarget.getBoundingClientRect().top - (viewport?.getBoundingClientRect().top ?? 0);
        event.currentTarget.toggleAttribute("data-media-toolbar-below", top < 112);
      }}
      onPointerLeave={() => {
        setHovered(false);
        if (connectionDraft) onDraftHoverNode?.(null);
      }}
      onClick={(event) => { if (!isInteractiveElement(event.target)) onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey); }}
    >
      {/* ── External title（对齐影策 NodeExternalHeader：h-6 行，12px 名称 + 9px 量度）──
          外层世界坐标锚在节点顶边，内层 scale(1/zoom) 反向缩放，far 档隐藏。 */}
      <div className="absolute left-0 overflow-visible" style={{ top: -24, width: node.box.width }} data-node-title aria-label={`节点标题 ${node.title}`}>
        <div
          className="flex h-6 items-center gap-1 px-0.5"
          style={{ transform: "scale(var(--canvas-inv-zoom, 1))", transformOrigin: "left center", whiteSpace: "nowrap", maxWidth: `min(240px, calc(${Math.round(node.box.width)}px * var(--canvas-zoom, 1)))`, color: titleActive ? "var(--canvas-node-text)" : "var(--canvas-node-muted)" }}
        >
          <meta.icon className="size-3 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <NodeTitleDisplay nodeId={node.id} title={node.title} onRename={onTitleRename} meta={titleMeta(node)} active={titleActive} />
          {node.locked ? <span className="ml-0.5 shrink-0" title="已锁定（右键解锁）" aria-label="已锁定"><Lock className="size-3 text-ink-floor" aria-hidden="true" /></span> : null}
        </div>
      </div>

      {/* ── Card body ── */}
      <article
        className={`relative overflow-hidden rounded-[12px] border transition-[box-shadow,border-color] duration-150 ${shellClass} ${editing && isTextNode ? "!bg-surface-app" : ""}`}
        style={shellStyle}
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
            {renderMiniPreview(node, template, (action) => onTryAction(action, node.id), onMediaDimensions ? (w, h) => onMediaDimensions(node.id, w, h) : undefined, node.kind === "director" && onOpenDirector ? { onOpen: () => onOpenDirector(node.id), readNodeContent } : undefined, projectId)}
          </div>
        )}

        {badgeStatus ? <NodeStatusBadge status={badgeStatus} /> : null}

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

        {/* Director 节点不再有右上角快捷钮：3D-B 起卡面整体换成
            CanvasDirectorNodePanel，缩略图本体就是全屏入口（+右键/详情抽屉）。 */}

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
            onDownload={() => onDownloadText?.(node)}
          />
        </div>
      ) : null}

      {hasMediaContent && (node.kind === "image" || node.kind === "video") && !isGenerating ? (
        <div className="pointer-events-none opacity-0 transition-opacity duration-150 group-hover/node:pointer-events-auto group-hover/node:opacity-100 group-data-[selected=true]/node:pointer-events-auto group-data-[selected=true]/node:opacity-100">
        <MediaNodeContentToolbar
          kind={node.kind}
          refineActions={refineActionsFor(node)}
          onAction={(action) => dispatchMediaToolbarAction(node, action, {
            onInpaint: () => setInpaintOpen(true),
            onExpand: openMediaLightbox,
          })}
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
 *   - legal targets use the canvas emphasis token; the drag source stays neutral
 *     and illegal targets dim.
 * Sizes are expressed in canvas world units and counter-scaled by 1/zoom so
 * the screen footprint stays stable at every zoom level.
 */

/**
 * 节点级 memo 边界：回调签名全部带 nodeId（Stage 传稳定 handler），node 引用
 * 未变的节点在画布任何重渲时跳过——轮询/流式/banner 不再 O(N) 重渲全部卡片。
 *
 * 裁剪豁免约定（千节点性能 L1）：Stage 按视口裁剪渲染列表，但拖拽/
 * 多选拖/resize 中的节点（dragExemptNodeIds）必须保持挂载——拖拽帧路径是
 * use-canvas-gestures 的 DOM 直写（卡片 transform + 邻接边 d 属性），卡片被
 * 裁剪卸载后直写目标消失，拖拽预览会断裂。新加入“写卡片 DOM”的帧路径时
 * 同步维护该豁免集（canvas-workspace-view 的 stageDragExemptIds）。
 */
export const WorkflowNodeCard = memo(WorkflowNodeCardImpl);
