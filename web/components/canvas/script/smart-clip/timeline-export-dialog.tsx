"use client";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type TimelineExportState =
  | { phase: "working"; label: string }
  | { phase: "succeeded" }
  | { phase: "failed"; text: string };

/** 时间线导出进度/结果对话框（浏览器本地导出：成功后文件已自动下载，无链接态）。 */
export function TimelineExportDialog({ state, onClose }: {
  state: TimelineExportState | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={state !== null} onOpenChange={(next) => { if (!next) onClose(); }}>
      {state ? (
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>导出成片</DialogTitle></DialogHeader>
          {state.phase === "working" ? (
            <div className="flex flex-col gap-2 py-1">
              <div className="h-1.5 w-full overflow-hidden rounded bg-surface-input">
                <div className="h-full w-1/3 animate-pulse rounded bg-accent-info/70" />
              </div>
              <p className="text-xs text-ink-muted">{state.label}</p>
            </div>
          ) : state.phase === "succeeded" ? (
            <div className="flex flex-col gap-2 py-1">
              <p className="text-xs font-semibold text-accent-success">成片已导出</p>
              <p className="text-[11px] text-ink-floor">浏览器本地合成完成，mp4 已下载到本机。</p>
            </div>
          ) : (
            <p className="py-1 text-xs leading-5 text-accent-danger">{state.text}</p>
          )}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
