"use client";

import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { dispatchNodeDataPatch, stepFontSize, TEXT_FONT_SIZE_MAX, TEXT_FONT_SIZE_MIN } from "@/lib/zhiying/canvas-node-data";

/** Y11a K5：文本节点字号增减。字号存 content.data.fontSize，走节点数据写回通道；锁定节点整体禁用。 */
export function TextFontToolbar({ nodeId, current, disabled = false }: { nodeId: WorkflowNodeId; current?: number; disabled?: boolean }) {
  const size = current ?? 14;
  const set = (direction: "up" | "down") => dispatchNodeDataPatch(nodeId, { fontSize: stepFontSize(current, direction) });
  return (
    <div className="flex items-center gap-0.5" data-text-font-toolbar role="group" aria-label="文本字号">
      <button
        type="button"
        aria-label="减小字号"
        title={`减小字号（最小 ${TEXT_FONT_SIZE_MIN}px）`}
        disabled={disabled || size <= TEXT_FONT_SIZE_MIN}
        onClick={(event) => { event.stopPropagation(); set("down"); }}
        className="grid size-8 place-items-center rounded-lg text-[13px] font-semibold text-ink-muted transition hover:bg-surface-hover hover:text-ink disabled:opacity-40"
        onPointerDown={(event) => event.stopPropagation()}
      >
        A−
      </button>
      <span className="min-w-8 text-center text-[10px] tabular-nums text-ink-floor" aria-live="polite">{size}px</span>
      <button
        type="button"
        aria-label="增大字号"
        title={`增大字号（最大 ${TEXT_FONT_SIZE_MAX}px）`}
        disabled={disabled || size >= TEXT_FONT_SIZE_MAX}
        onClick={(event) => { event.stopPropagation(); set("up"); }}
        className="grid size-8 place-items-center rounded-lg text-[13px] font-semibold text-ink-muted transition hover:bg-surface-hover hover:text-ink disabled:opacity-40"
        onPointerDown={(event) => event.stopPropagation()}
      >
        A+
      </button>
    </div>
  );
}
