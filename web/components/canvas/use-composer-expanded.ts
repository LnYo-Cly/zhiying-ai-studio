"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { resizeDelta, type ExpandedResizeDraft } from "./composer-expanded-overlay";

/** 展开态尺寸/拖拽/Escape 只服务于 Composer 外壳，抽离后节点主组件保持可读。 */
export function useComposerExpanded() {
  const [expanded, setExpanded] = useState(false);
  const [expandedSize, setExpandedSize] = useState({ width: 800, height: 582.5 });
  const resizeRef = useRef<ExpandedResizeDraft | null>(null);

  useEffect(() => {
    if (!expanded) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setExpanded(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const move = (event: PointerEvent) => {
      const draft = resizeRef.current;
      if (!draft) return;
      const delta = resizeDelta(draft.edge, event.clientX - draft.startX, event.clientY - draft.startY);
      setExpandedSize({
        width: Math.max(520, Math.min(window.innerWidth - 32, draft.width + delta.width)),
        height: Math.max(360, Math.min(window.innerHeight - 32, draft.height + delta.height)),
      });
    };
    const up = () => { resizeRef.current = null; };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      resizeRef.current = null;
    };
  }, [expanded]);

  const startResize = (edge: ExpandedResizeDraft["edge"], event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    resizeRef.current = { edge, startX: event.clientX, startY: event.clientY, width: expandedSize.width, height: expandedSize.height };
  };

  return { expanded, setExpanded, expandedSize, startResize };
}
