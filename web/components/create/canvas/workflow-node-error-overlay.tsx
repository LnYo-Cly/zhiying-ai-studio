"use client";

import { Pencil, RefreshCw, TriangleAlert } from "lucide-react";
import { friendlyGenerationError } from "@/lib/zhiying/generation-error";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";

type RetryMode = "direct" | "edit";

function stopPropagation(event: React.SyntheticEvent) {
  event.stopPropagation();
}

function dispatchRetry(nodeId: WorkflowNodeId, mode: RetryMode) {
  window.dispatchEvent(new CustomEvent("zhiying:canvas-retry-generation", { detail: { nodeId, mode } }));
}

/** D 错误态：不再整卡刷红——右上角标 + 底部一行错误摘要 + 重试/改参入口。
 *  节点仍是内容容器，错误信息降为次级提示，不遮挡主要内容。 */
export function WorkflowNodeErrorOverlay({ nodeId, errorDetails }: { nodeId: WorkflowNodeId; errorDetails?: string }) {
  const { summary, detail } = friendlyGenerationError(errorDetails);
  const retry = (mode: RetryMode) => (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    dispatchRetry(nodeId, mode);
  };

  return (
    <>
      <span
        className="absolute right-2 top-2 z-10 grid size-6 place-items-center rounded-full border border-accent-danger/40 bg-surface-node text-accent-danger shadow-sm"
        title={detail}
        aria-label="生成失败"
      >
        <TriangleAlert className="size-3.5" aria-hidden="true" />
      </span>
      <div
        className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-1.5 border-t border-line bg-surface-node/95 px-2.5 py-1.5 backdrop-blur-sm"
        data-node-error-strip
        onClick={stopPropagation}
        onMouseDown={stopPropagation}
        onPointerDown={stopPropagation}
        onDoubleClick={stopPropagation}
      >
        <span className="min-w-0 flex-1 truncate text-[11px] text-ink-muted" role="alert" title={detail !== summary ? detail : undefined}>
          {summary}
        </span>
        <button
          type="button"
          className="flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] text-ink transition hover:bg-surface-hover"
          aria-label="直接重试生成"
          onClick={retry("direct")}
        >
          <RefreshCw className="size-3" aria-hidden="true" />
          重试
        </button>
        <button
          type="button"
          className="grid size-6 shrink-0 place-items-center rounded-md text-ink-muted transition hover:bg-surface-hover hover:text-ink"
          aria-label="编辑参数后重试"
          title="编辑参数后重试"
          onClick={retry("edit")}
        >
          <Pencil className="size-3" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
