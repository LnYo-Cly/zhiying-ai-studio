"use client";

import { useEffect, useMemo, useState } from "react";
import type { DragDraft, MultiDragDraft, PanDraft } from "./canvas-types";

/** I3 模式状态机的 reference-pick 镜像事件：权威 state 在 CanvasStage 内部
 *  （banner + handleCardSelect 拦截都在那里），经 node-layer 用本事件上抛给
 *  workspace 层做 viewport 模式 class 派生——纯 class，零 JS 逐节点光标计算。 */
export const CANVAS_REFERENCE_PICK_EVENT = "zhiying:canvas-reference-pick";

export function emitReferencePickMode(active: boolean) {
  window.dispatchEvent(new CustomEvent(CANVAS_REFERENCE_PICK_EVENT, { detail: { active } }));
}

/** 画布空白区光标分工（LibTV §9）：select=自定义 SVG 箭头（.canvas-cursor-arrow，
 *  globals.css 定义 data-URI 光标）；抓手工具/Space 按住=grab，按下=grabbing；
 *  panDraft 存续期（Space/中键/抓手拖）=grabbing。 */
export function canvasCursorClassName({ moveToolActive, spaceHeld, panning }: { moveToolActive: boolean; spaceHeld: boolean; panning: boolean }): string {
  if (panning) return "cursor-grabbing";
  if (moveToolActive || spaceHeld) return "cursor-grab active:cursor-grabbing";
  return "canvas-cursor-arrow";
}

export type CanvasModeFlags = {
  referencePick?: boolean;
  altCopy?: boolean;
  /** 预留挂载位（LibTV §10 同表）：capture 仍只留 class 槽。 */
  capture?: boolean;
  /** 专注模式（Y11c-2 K8）：状态真源在 useCanvasFocus，这里只负责出 class。 */
  focus?: boolean;
};

export function canvasModeClassName(modes: CanvasModeFlags): string {
  return [
    modes.referencePick ? "mode-reference-pick" : "",
    modes.altCopy ? "mode-alt-copy" : "",
    modes.capture ? "mode-capture" : "",
    modes.focus ? "mode-focus" : "",
  ].filter(Boolean).join(" ");
}

/** data-ref-pickable 三态（LibTV §10）：composer 宿主=0（不可引用）、
 *  已连入引用的源节点=connected、其余=1（可引用）。 */
export function refPickableState(nodeId: string, composerTargetId: string | null, connectedSourceIds: ReadonlySet<string>): "0" | "1" | "connected" {
  if (nodeId === composerTargetId) return "0";
  return connectedSourceIds.has(nodeId) ? "connected" : "1";
}

function isEditableTarget(target: EventTarget | null) {
  const element = target instanceof HTMLElement ? target : null;
  return Boolean(element && (element.tagName === "INPUT" || element.tagName === "TEXTAREA" || element.tagName === "SELECT" || element.isContentEditable));
}

/** viewport 光标/模式 class 的唯一派生口（canvas-workspace-view viewportClassName 消费）。
 *  - reference-pick：订阅 node-layer 镜像事件；
 *  - alt-copy：dragDraft/multiDragDraft.duplicate（Alt 检测在 startNodeDrag 锁存）；
 *  - focus：专注模式由 useCanvasFocus 提供真源，这里只把 flag 落成 mode-focus；
 *  - Space 按住：本地监听（画布键盘 hook 的 spacePressedRef 不驱动渲染，这里要的是 UI 态）。 */
export function useCanvasModes({ moveToolActive, panDraft, dragDraft, multiDragDraft, focus = false }: {
  moveToolActive: boolean;
  panDraft: PanDraft | null;
  dragDraft: DragDraft | null;
  multiDragDraft: MultiDragDraft | null;
  focus?: boolean;
}) {
  const [referencePick, setReferencePick] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  useEffect(() => {
    const onPick = (event: Event) => setReferencePick(Boolean((event as CustomEvent<{ active?: boolean }>).detail?.active));
    window.addEventListener(CANVAS_REFERENCE_PICK_EVENT, onPick);
    return () => window.removeEventListener(CANVAS_REFERENCE_PICK_EVENT, onPick);
  }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.code === "Space" && !isEditableTarget(event.target)) setSpaceHeld(true); };
    const onKeyUp = (event: KeyboardEvent) => { if (event.code === "Space") setSpaceHeld(false); };
    const onBlur = () => setSpaceHeld(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
  const cursorClassName = useMemo(
    () => canvasCursorClassName({ moveToolActive, spaceHeld, panning: Boolean(panDraft) }),
    [moveToolActive, spaceHeld, panDraft],
  );
  const modeClassName = useMemo(
    () => canvasModeClassName({ referencePick, altCopy: Boolean(dragDraft?.duplicate || multiDragDraft?.duplicate), focus }),
    [referencePick, dragDraft, multiDragDraft, focus],
  );
  return { cursorClassName, modeClassName };
}
