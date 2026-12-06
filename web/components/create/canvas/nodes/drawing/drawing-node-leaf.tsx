"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ImageIcon, PencilLine } from "lucide-react";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import {
  DRAWING_SAVE_EVENT,
  drawingSummary,
  isDrawingEmpty,
  readDrawingDocument,
  type DrawingDocument,
  type DrawingSaveDetail,
  type DrawingSaveResult,
} from "@/lib/zhiying/drawing-node";

// tldraw 编辑器是「点开才用」的大件：动态边界让 tldraw 不进 /canvas 首编译图，
// 首次打开编辑器时才加载；loading 复用 Dialog/Spinner 原语，弹层几何与编辑器一致。
const DrawingEditorModal = dynamic(
  () => import("./drawing-editor-modal").then((module) => module.DrawingEditorModal),
  {
    ssr: false,
    loading: () => (
      <Dialog open>
        <DialogContent
          showCloseButton={false}
          className="flex h-[min(92dvh,860px)] w-[min(96vw,1200px)] max-w-none items-center justify-center rounded-2xl border-line-strong bg-surface-deep p-0 sm:max-w-none"
        >
          <DialogTitle className="sr-only">绘图</DialogTitle>
          <Spinner className="size-6" />
        </DialogContent>
      </Dialog>
    ),
  },
);

/**
 * 绘图节点卡面（契约 produces:"image"）：
 * - 空态：虚线底 +「打开绘图」；
 * - 内容态：PNG 预览 +「N 个图形 · M 个页面」+ 再次编辑；整区可点开编辑器
 *   （点绘图节点直接开编辑器，不分空/内容态）；
 * - 失败态：原因可见，可重开编辑器恢复；
 * - 保存后派发 zhiying:drawing-save（document + 真实 PNG blob），
 *   整合层据此写回 content.data / preview.assets 供下游引用。
 */
export function DrawingNodeLeaf({ node, onMediaDimensions }: WorkflowNodeLeafProps) {
  const persisted = useMemo<DrawingDocument | null>(
    () => (node.content?.kind === "drawing" ? readDrawingDocument(node.content.data) : null),
    [node.content],
  );
  // 写回走事件（本批次不含整合 hooks）：保存后先本地落显，外部写回后让位。
  const [optimistic, setOptimistic] = useState<DrawingDocument | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => setOptimistic(null), [node.content]);
  const doc = optimistic ?? persisted;

  const openEditor = useCallback((event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    setOpen(true);
  }, []);

  const onSave = useCallback((result: DrawingSaveResult) => {
    setOptimistic(result.document);
    setOpen(false);
    const detail: DrawingSaveDetail = { nodeId: node.id, document: result.document, blob: result.blob };
    window.dispatchEvent(new CustomEvent(DRAWING_SAVE_EVENT, { detail }));
  }, [node.id]);

  let body;
  if (node.status === "error") {
    body = (
      <div className="flex size-full flex-col items-center justify-center gap-3 bg-transparent px-5 py-4" data-drawing-error>
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-accent-danger/35 bg-accent-danger/10 text-accent-danger"><ImageIcon className="size-5" strokeWidth={1.6} aria-hidden="true" /></span>
        <p className="text-center text-xs leading-5 text-ink-muted" role="alert">{node.errorDetails || "绘图内容不可用"}</p>
        <Button type="button" variant="outline" size="sm" onClick={openEditor}>重新打开绘图</Button>
      </div>
    );
  } else if (!doc || isDrawingEmpty(doc)) {
    body = (
      <button
        type="button"
        className="flex size-full flex-col items-center justify-center gap-2.5 bg-transparent px-5 py-4 text-ink-muted transition-colors hover:bg-surface-hover/25 hover:text-ink"
        onClick={openEditor}
        data-drawing-empty
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-dashed border-line-strong/70 bg-surface-hover/40 text-ink-floor"><PencilLine className="size-5" strokeWidth={1.6} aria-hidden="true" /></span>
        <span className="text-xs font-medium">打开绘图</span>
      </button>
    );
  } else {
    body = (
      <div className="relative size-full overflow-hidden bg-surface-deep" data-drawing-content>
        <button
          type="button"
          className="absolute inset-0 block size-full cursor-pointer"
          onClick={openEditor}
          aria-label={`打开绘图编辑器（${drawingSummary(doc)}）`}
        >
          {doc.previewUrl ? (
            <img
              src={doc.previewUrl}
              alt=""
              className="size-full object-contain"
              onLoad={(event) => onMediaDimensions?.(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)}
            />
          ) : (
            <span className="flex size-full items-center justify-center">
              <ImageIcon className="size-10 text-ink-floor" aria-hidden="true" />
            </span>
          )}
        </button>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1 pt-4">
          <span className="truncate text-[11px] font-semibold text-white">{drawingSummary(doc)}</span>
          <button
            type="button"
            className="pointer-events-auto flex shrink-0 items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] text-white/95 backdrop-blur-xs transition-colors hover:bg-black/80"
            onClick={openEditor}
          >
            <PencilLine className="size-3" aria-hidden="true" />
            再次编辑
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {body}
      {open ? (
        <DrawingEditorModal
          title={node.title}
          initialSnapshot={doc?.snapshot}
          onSave={onSave}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
