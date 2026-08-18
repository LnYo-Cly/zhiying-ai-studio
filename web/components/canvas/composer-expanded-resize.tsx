import type { PointerEvent as ReactPointerEvent } from "react";

export type ExpandedResizeEdge = "top" | "right" | "bottom" | "left" | "top-right" | "bottom-right" | "bottom-left" | "top-left";
export type ExpandedResizeDraft = { edge: ExpandedResizeEdge; startX: number; startY: number; width: number; height: number };

export const EXPANDED_DEFAULT_SIZE = { width: 800, height: 582.5 };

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

export function ExpandedResizeHandles({ onStart }: { onStart: (edge: ExpandedResizeEdge, event: ReactPointerEvent<HTMLButtonElement>) => void }) {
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
