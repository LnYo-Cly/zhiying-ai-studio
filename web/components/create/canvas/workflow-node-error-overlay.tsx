"use client";

import { Pencil, RefreshCw, TriangleAlert } from "lucide-react";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";

type RetryMode = "direct" | "edit";

function stopPropagation(event: React.SyntheticEvent) {
  event.stopPropagation();
}

function dispatchRetry(nodeId: WorkflowNodeId, mode: RetryMode) {
  window.dispatchEvent(new CustomEvent("zhiying:canvas-retry-generation", { detail: { nodeId, mode } }));
}

export function WorkflowNodeErrorOverlay({ nodeId, errorDetails }: { nodeId: WorkflowNodeId; errorDetails?: string }) {
  const message = errorDetails?.trim() || "生成失败";
  const retry = (mode: RetryMode) => (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    dispatchRetry(nodeId, mode);
  };

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface-deep/70 p-3">
      <div className="flex max-w-[260px] flex-col items-center justify-center gap-2 text-center">
        <TriangleAlert className="size-5 text-accent-danger" aria-hidden="true" />
        <p className="max-w-[260px] text-[11px] leading-5 text-accent-danger" role="alert">{message}</p>
        <div className="flex h-8 items-center overflow-hidden rounded-full border border-accent-danger/50 text-[11px] text-accent-danger">
          <button
            type="button"
            className="flex h-full items-center gap-1.5 px-3 transition hover:bg-accent-danger/10 hover:scale-[1.02]"
            aria-label="直接重试生成"
            onMouseDown={stopPropagation}
            onPointerDown={stopPropagation}
            onClick={retry("direct")}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>直接重试</span>
          </button>
          <button
            type="button"
            className="grid size-8 place-items-center border-l border-accent-danger/50 transition hover:bg-accent-danger/10 hover:scale-[1.02]"
            aria-label="编辑参数后重试"
            title="编辑参数后重试"
            onMouseDown={stopPropagation}
            onPointerDown={stopPropagation}
            onClick={retry("edit")}
          >
            <Pencil className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
