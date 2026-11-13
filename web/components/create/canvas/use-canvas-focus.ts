"use client";

import { useCallback, useEffect, useState } from "react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";

/**
 * 画布专注模式（Y11c-2 K8）：选中节点进专注，画布取景到它，其余节点变暗。
 *
 * 状态只有 focusNodeId 一个真源：viewport 的 `mode-focus` class 仍由 useCanvasModes 的
 * focus 槽派生（不另起模式状态机），变暗是 CSS 的事（.mode-focus + 节点卡 data-selected）。
 */
export function useCanvasFocus({ fitCanvas, selectedNodeId }: {
  fitCanvas: (target: readonly WorkflowNodeId[]) => void;
  /** 当前单选节点：专注态跟随它改目标，专注条标题与高亮才和画布一致。 */
  selectedNodeId: WorkflowNodeId | null;
}) {
  const [focusNodeId, setFocusNodeId] = useState<WorkflowNodeId | null>(null);

  const enterFocus = useCallback((nodeId: WorkflowNodeId) => {
    setFocusNodeId(nodeId);
    fitCanvas([nodeId]);
  }, [fitCanvas]);

  const exitFocus = useCallback(() => setFocusNodeId(null), []);

  // 专注态跟随选中：点另一张卡即换专注对象并重新框住（否则变亮的是新卡、专注条还是旧名）；
  // 选中被清空（点空白）也退专注——变暗规则按 data-selected 走，没有选中就无从谈「其余节点」。
  useEffect(() => {
    if (!focusNodeId) return;
    if (!selectedNodeId) { setFocusNodeId(null); return; }
    if (selectedNodeId === focusNodeId) return;
    setFocusNodeId(selectedNodeId);
    fitCanvas([selectedNodeId]);
  }, [fitCanvas, focusNodeId, selectedNodeId]);

  // Esc 退出：capture 阶段拦下，避免画布键盘 hook 的 Escape 级联同一次按键又清掉选中
  // （专注条依赖选中态，一次按键不能既退专注又清选区）。编辑态（输入/文本）不劫持。
  useEffect(() => {
    if (!focusNodeId) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      event.stopPropagation();
      setFocusNodeId(null);
    }
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [focusNodeId]);

  return { focusNodeId, enterFocus, exitFocus };
}
