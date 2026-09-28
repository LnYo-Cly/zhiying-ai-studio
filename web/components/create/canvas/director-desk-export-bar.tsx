"use client";

import { Camera, ChevronDown, Loader2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { WorkflowNodeId } from "@/lib/zhiying/workflow-model";

/**
 * G15：导演台右下角「导出为参考」操作条。
 * 主按钮导出当前渲染帧为画布图片节点；下拉可选接入某个下游视频节点（reference 边）。
 */
export function DirectorDeskExportBar({ targets, busy, message, onExport }: {
  targets: { id: WorkflowNodeId; title: string }[];
  busy: boolean;
  message?: string;
  onExport: (targetNodeId?: WorkflowNodeId) => void;
}) {
  return (
    <div className="absolute bottom-6 right-6 z-[90] flex flex-col items-end gap-1.5" data-director-export-bar>
      {message ? (
        <div className="max-w-xs rounded-md border border-white/10 bg-black/75 px-2.5 py-1.5 text-[11px] leading-4 text-white/85 shadow-xl backdrop-blur">
          {message}
        </div>
      ) : null}
      <div className="flex items-stretch overflow-hidden rounded-full border border-white/15 bg-black/70 shadow-xl backdrop-blur">
        <button
          type="button"
          disabled={busy}
          onClick={() => onExport(undefined)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-white/90 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
          title="截取当前机位画面，生成画布图片参考节点"
          data-export-frame
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
          {busy ? "导出中…" : "导出为参考"}
        </button>
        <Popover>
          <PopoverTrigger
            disabled={busy}
            className="flex items-center border-l border-white/10 px-1.5 text-white/70 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
            aria-label="选择接入的下游视频节点"
            data-export-frame-targets
          >
            <ChevronDown className="size-3.5" />
          </PopoverTrigger>
          <PopoverContent align="end" side="top" sideOffset={8} className="w-64 gap-1.5">
            <p className="px-1 text-xs font-medium text-popover-foreground">导出并接入下游参考</p>
            {targets.length ? targets.map((target) => (
              <button
                key={target.id}
                type="button"
                onClick={() => onExport(target.id)}
                className="flex w-full items-center gap-1.5 truncate rounded-md px-2 py-1.5 text-left text-xs text-popover-foreground transition hover:bg-foreground/10"
                data-export-frame-target={target.id}
              >
                {target.title}
              </button>
            )) : (
              <p className="px-1 text-[11px] text-muted-foreground">暂无可接入的下游视频节点（导出后可在画布手动连线）。</p>
            )}
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
