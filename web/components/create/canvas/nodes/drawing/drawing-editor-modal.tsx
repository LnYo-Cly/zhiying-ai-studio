"use client";

import { useCallback, useRef, useState } from "react";
import { createTLStore, getSnapshot, loadSnapshot, Tldraw, type Editor, type TLStore } from "tldraw";
import "tldraw/tldraw.css";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  parseDrawingSnapshot,
  pngDataUrl,
  serializeDrawingSnapshot,
  type DrawingSaveResult,
} from "@/lib/zhiying/drawing-node";

/** PNG Blob → data URL（卡面预览用；真实 PNG 本体经 result.blob 交给下游）。 */
async function blobToPngDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return pngDataUrl(btoa(binary));
}

/**
 * 绘图编辑器弹层（tldraw 单一选型）：
 * - createTLStore 建本地 store，有快照则 loadSnapshot 往返续编；
 * - 保存：当前页无图形只存快照；有图形按页面包围盒导出 PNG blob + 预览 data URL。
 */
export function DrawingEditorModal({
  title,
  initialSnapshot,
  onSave,
  onClose,
}: {
  title?: string;
  initialSnapshot?: string;
  onSave: (result: DrawingSaveResult) => void;
  onClose: () => void;
}) {
  const editorRef = useRef<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [store] = useState<TLStore>(() => {
    const next = createTLStore();
    const snapshot = parseDrawingSnapshot(initialSnapshot);
    if (snapshot) loadSnapshot(next, snapshot as Parameters<typeof loadSnapshot>[1]);
    return next;
  });

  const onMount = useCallback((editor: Editor) => {
    editorRef.current = editor;
    editor.setCurrentTool("draw");
  }, []);

  const save = useCallback(async () => {
    const editor = editorRef.current;
    if (!editor || busy) return;
    setBusy(true);
    setError(null);
    try {
      const ids = [...editor.getCurrentPageShapeIds()];
      const snapshot = serializeDrawingSnapshot(getSnapshot(editor.store));
      const pageCount = editor.getPages().length;
      const bounds = ids.length ? editor.getShapesPageBounds(ids) : null;
      if (!bounds) {
        onSave({ document: { snapshot, shapeCount: 0, pageCount } });
        return;
      }
      const { blob } = await editor.toImage(ids, {
        format: "png",
        background: true,
        pixelRatio: 1,
        darkMode: false,
      });
      const previewUrl = await blobToPngDataUrl(blob);
      onSave({ document: { snapshot, previewUrl, shapeCount: ids.length, pageCount }, blob });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "导出失败，请重试。");
      setBusy(false);
    }
  }, [busy, onSave]);

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        onWheel={(event) => event.stopPropagation()}
        className="flex h-[min(92dvh,860px)] w-[min(96vw,1200px)] max-w-none sm:max-w-none flex-col gap-0 overflow-hidden rounded-2xl border-line-strong bg-surface-deep p-0"
      >
        <DialogTitle className="sr-only">绘图{title ? ` · ${title}` : ""}</DialogTitle>
        <div className="flex shrink-0 items-center justify-between border-b border-line-soft px-4 py-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">绘图</div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>取消</Button>
            <Button type="button" disabled={busy} onClick={() => void save()}>
              {busy ? "导出中…" : "保存"}
            </Button>
          </div>
        </div>
        <div className="relative min-h-0 flex-1">
          <Tldraw store={store} onMount={onMount} />
        </div>
        {error ? <p role="alert" className="px-4 pb-2 text-xs text-accent-danger">{error}</p> : null}
      </DialogContent>
    </Dialog>
  );
}
