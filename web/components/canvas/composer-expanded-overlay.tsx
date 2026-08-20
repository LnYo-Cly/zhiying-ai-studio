"use client";

import { Minimize2 } from "lucide-react";
import { type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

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
  return createPortal(
    <>
      <div className="fixed inset-0 z-[800] bg-black/60" role="presentation" onClick={onClose} data-composer-expanded-backdrop />
      <div
        className="fixed left-1/2 top-1/2 z-[801] flex max-h-[calc(100dvh-32px)] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[16px] border border-line-strong bg-surface-toolbar shadow-[0_24px_80px_rgba(0,0,0,.45)]"
        style={{ width, height }}
        role="dialog"
        aria-modal="true"
        aria-label={`${title} 展开编辑`}
        data-composer-expanded
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); onClose(); } }}
        tabIndex={-1}
      >
        <ExpandedResizeHandles onStart={onResizeStart} />
        <button type="button" className="bg-surface-toolbar absolute right-2 top-2 z-10 grid size-7 place-items-center rounded-lg text-[#919191] transition-[background-color,color,transform] duration-150 hover:bg-[#303030] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 active:scale-[0.96]" onClick={onClose} aria-label="收起编辑">
          <Minimize2 className="size-3.5" />
        </button>
        <div className="min-h-0 flex-1 px-3 py-3">{promptField}</div>
        <div className="shrink-0 px-2 pb-2">{bottomBar}</div>
      </div>
      {extra}
    </>,
    document.body,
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
