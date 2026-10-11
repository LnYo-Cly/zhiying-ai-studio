"use client";

import { type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

type ExpandedResizeEdge = "top" | "right" | "bottom" | "left" | "top-right" | "bottom-right" | "bottom-left" | "top-left";

export type ExpandedResizeDraft = {
  edge: ExpandedResizeEdge;
  startX: number;
  startY: number;
  width: number;
  height: number;
};

export function resizeDelta(edge: ExpandedResizeEdge, dx: number, dy: number) {
  const left = edge.includes("left");
  const right = edge.includes("right");
  const top = edge.includes("top");
  const bottom = edge.includes("bottom");
  return {
    width: right ? dx : left ? -dx : 0,
    height: bottom ? dy : top ? -dy : 0,
  };
}

/** 展开 Composer：portal 到 body，避免画布 scale 把 fixed 变成浮框。 */
export function ComposerExpandedOverlay({
  title,
  width,
  height,
  promptField,
  bottomBar,
  extra,
  onClose,
  onResizeStart,
}: {
  title: string;
  width: number;
  height: number;
  promptField: ReactNode;
  bottomBar: ReactNode;
  extra?: ReactNode;
  onClose: () => void;
  onResizeStart: (edge: ExpandedResizeEdge, event: ReactPointerEvent<HTMLButtonElement>) => void;
}) {
  return (
    <>
      {/* ui Dialog：portal/遮罩/Escape/焦点陷阱自带；自绘 resize 手柄保留（自定义交互） */}
      <Dialog open onOpenChange={(next) => { if (!next) onClose(); }} data-composer-expanded>
        <DialogContent
          showCloseButton
          className="flex max-h-[calc(100dvh-32px)] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-[16px] border border-line-strong bg-surface-toolbar p-0 shadow-pop sm:max-w-[calc(100vw-32px)]"
          style={{ width, height }}
        >
          <DialogTitle className="sr-only">{`${title} 展开编辑`}</DialogTitle>
          <ExpandedResizeHandles onStart={onResizeStart} />
          <div className="min-h-0 flex-1 px-3 py-3">{promptField}</div>
          <div className="shrink-0 px-2 pb-2">{bottomBar}</div>
        </DialogContent>
      </Dialog>
      {extra}
    </>
  );
}

function ExpandedResizeHandles({ onStart }: { onStart: (edge: ExpandedResizeEdge, event: ReactPointerEvent<HTMLButtonElement>) => void }) {
  const handles: Array<{ edge: ExpandedResizeEdge; className: string; label: string }> = [
    { edge: "top", className: "inset-x-3 top-0 h-2 cursor-ns-resize", label: "调整展开面板高度" },
    { edge: "right", className: "inset-y-3 right-0 w-2 cursor-ew-resize", label: "调整展开面板宽度" },
    { edge: "bottom", className: "inset-x-3 bottom-0 h-2 cursor-ns-resize", label: "调整展开面板高度" },
    { edge: "left", className: "inset-y-3 left-0 w-2 cursor-ew-resize", label: "调整展开面板宽度" },
    { edge: "top-left", className: "left-0 top-0 size-3 cursor-nwse-resize", label: "调整展开面板大小" },
    { edge: "top-right", className: "right-0 top-0 size-3 cursor-nesw-resize", label: "调整展开面板大小" },
    { edge: "bottom-left", className: "bottom-0 left-0 size-3 cursor-nesw-resize", label: "调整展开面板大小" },
    { edge: "bottom-right", className: "bottom-0 right-0 size-3 cursor-nwse-resize", label: "调整展开面板大小" },
  ];
  return <>{handles.map((handle) => <button key={handle.edge} type="button" aria-label={handle.label} data-composer-resize-handle className={`absolute z-20 bg-transparent ${handle.className}`} onPointerDown={(event) => onStart(handle.edge, event)} />)}</>;
}
