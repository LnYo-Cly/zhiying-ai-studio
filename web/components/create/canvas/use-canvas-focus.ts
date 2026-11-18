"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";

/**
 * 画布专注模式（Y11c-2 K8）：选中节点进专注，画布取景到它，其余节点变暗。
 *
 * 状态只有 focusNodeIds 一个真源：viewport 的 `mode-focus` class 仍由 useCanvasModes 的
 * focus 槽派生（不另起模式状态机），变暗是 CSS 的事（.mode-focus + 节点卡 data-selected）。
 * 多选专注是同一状态的复数：`focusNodeId` 保留首个元素，旧调用点与专注条单节点标题不变。
 */
export function useCanvasFocus({ fitCanvas, selectedNodeId, selectedNodeIds }: {
  fitCanvas: (target: readonly WorkflowNodeId[]) => void;
  /** 当前单选节点：专注态跟随它改目标，专注条标题与高亮才和画布一致。 */
  selectedNodeId: WorkflowNodeId | null;
  /** 当前多选集合：非空时优先于 selectedNodeId（多选 2+ 节点也能专注）。 */
  selectedNodeIds?: ReadonlySet<WorkflowNodeId>;
}) {
  const [focusNodeIds, setFocusNodeIds] = useState<WorkflowNodeId[]>([]);
  // 有效选中集合：多选非空优先，否则单元素 [selectedNodeId]。
  const activeIds = useMemo<WorkflowNodeId[]>(() => {
    if (selectedNodeIds && selectedNodeIds.size > 0) return [...selectedNodeIds];
    return selectedNodeId ? [selectedNodeId] : [];
  }, [selectedNodeId, selectedNodeIds]);

  /** 兼容单个 id、id 数组与省略（取当前选中集合）。 */
  const enterFocus = useCallback((targetIds?: readonly WorkflowNodeId[] | WorkflowNodeId) => {
    const ids = targetIds === undefined
      ? activeIds
      : typeof targetIds === "string" ? [targetIds] : [...targetIds];
    if (ids.length === 0) return;
    setFocusNodeIds(ids);
    fitCanvas(ids);
  }, [activeIds, fitCanvas]);

  const exitFocus = useCallback(() => setFocusNodeIds([]), []);

  // 专注态跟随选中：点另一张卡即换专注对象并重新框住（否则变亮的是新卡、专注条还是旧名）；
  // Shift 加选把专注集合扩到新选区；选中被清空（点空白）也退专注——变暗规则按 data-selected 走，
  // 没有选中就无从谈「其余节点」。
  useEffect(() => {
    if (focusNodeIds.length === 0) return;
    if (activeIds.length === 0) { setFocusNodeIds([]); return; }
    if (activeIds.length === focusNodeIds.length && activeIds.every((id) => focusNodeIds.includes(id))) return;
    setFocusNodeIds(activeIds);
    fitCanvas(activeIds);
  }, [activeIds, fitCanvas, focusNodeIds]);

  // Esc 退出：capture 阶段拦下，避免画布键盘 hook 的 Escape 级联同一次按键又清掉选中
  // （专注条依赖选中态，一次按键不能既退专注又清选区；单选与多选同等保留）。
  // 编辑态（输入/文本）不劫持。
  useEffect(() => {
    if (focusNodeIds.length === 0) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      event.stopPropagation();
      setFocusNodeIds([]);
    }
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [focusNodeIds.length]);

  return { focusNodeIds, focusNodeId: focusNodeIds[0] ?? null, enterFocus, exitFocus };
}
