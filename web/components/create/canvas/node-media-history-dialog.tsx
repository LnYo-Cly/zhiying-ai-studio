"use client";

import { useEffect, useRef, useState } from "react";
import { History as HistoryIcon, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { fetchNodeMediaHistory, type NodeMediaHistoryItem } from "@/lib/zhiying/node-media-history-api";
import { NODE_MEDIA_HISTORY_APPLY_EVENT } from "../hooks/canvas-node-media-history";

export type { NodeMediaHistoryItem };

function timeLabel(createdAt: string): string {
  const value = new Date(createdAt);
  return Number.isNaN(value.getTime()) ? createdAt : value.toLocaleString("zh-CN", { hour12: false });
}

/** 历史结果媒体预览：图片缩略图、视频/音频播放器（地址为资产签名投递形）。 */
function HistoryPreview({ item }: { item: NodeMediaHistoryItem }) {
  const src = item.urls[0];
  if (!src) return <div className="grid h-16 w-16 shrink-0 place-items-center rounded-lg bg-surface-hover text-[11px] text-ink-floor">无预览</div>;
  if (item.modality === "video") {
    return <video src={src} controls preload="metadata" className="h-16 w-24 shrink-0 rounded-lg bg-surface-deep object-cover" data-history-preview />;
  }
  if (item.modality === "audio") {
    return <audio src={src} controls preload="metadata" className="h-9 w-44 shrink-0" data-history-preview />;
  }
  return <img src={src} alt="历史版本预览" loading="lazy" className="h-16 w-16 shrink-0 rounded object-cover" />;
}

/**
 * K4 节点级媒体版本历史：按时间倒序列出本节点历次成功生成，可预览、可「设为当前」。
 * 「设为当前」只派发写回事件（画布监听器复用既有 patchNodeMedia 与撤销快照），不删历史。
 */
export function NodeMediaHistoryDialog({ projectId, nodeId, open, onOpenChange, io }: {
  projectId: string;
  nodeId: string;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  /** 测试注入点；缺省走后端 /media-history。 */
  io?: { list: () => Promise<NodeMediaHistoryItem[]> };
}) {
  const [items, setItems] = useState<NodeMediaHistoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  // io 由调用方内联构造，逐渲染换引用；只经 ref 读取，避免把 effect 拖进重取循环。
  const ioRef = useRef(io);
  ioRef.current = io;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setItems(null);
    setFailed(false);
    const list = ioRef.current?.list ?? (() => fetchNodeMediaHistory(projectId, nodeId));
    list()
      .then((next) => { if (!cancelled) setItems(next); })
      .catch(() => { if (!cancelled) { setItems([]); setFailed(true); } });
    return () => { cancelled = true; };
  }, [nodeId, open, projectId]);

  const apply = (item: NodeMediaHistoryItem) => {
    window.dispatchEvent(new CustomEvent(NODE_MEDIA_HISTORY_APPLY_EVENT, {
      detail: { nodeId, modality: item.modality, assetIds: item.assetIds, urls: item.urls },
    }));
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl" data-node-media-history>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-1.5 text-sm">
            <HistoryIcon className="size-4" /> 历史版本
          </DialogTitle>
        </DialogHeader>
        {items === null ? (
          <p className="flex items-center gap-1.5 py-2 text-[11px] text-ink-floor">
            <Loader2 className="size-3 animate-spin" /> 加载中…
          </p>
        ) : items.length === 0 ? (
          <p className="py-2 text-[11px] text-ink-floor">
            {failed ? "历史版本加载失败，请稍后重试。" : "暂无历史版本（本节点还没有成功生成记录）"}
          </p>
        ) : (
          <ScrollArea className="max-h-80">
            <ul className="flex flex-col gap-1 pr-2">
              {items.map((item) => (
                <li key={item.submissionId} className="flex items-center gap-2 rounded px-1.5 py-1.5 hover:bg-surface-hover/60" data-history-item>
                  <HistoryPreview item={item} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink">{item.promptSummary || "（无提示词）"}</p>
                    <p className="truncate text-[11px] text-ink-floor">
                      {timeLabel(item.createdAt)} · {item.model || "未知模型"} · {item.assetIds.length} 个结果
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => apply(item)}
                    disabled={!item.urls.length}
                    className="shrink-0 rounded-lg border border-line px-2 py-1 text-[11px] text-ink-muted transition hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    设为当前
                  </button>
                </li>
              ))}
            </ul>
          </ScrollArea>
        )}
        <p className="text-[11px] text-ink-floor">「设为当前」把该次结果的地址与资产写回节点（可撤销），历史记录不删除。</p>
      </DialogContent>
    </Dialog>
  );
}
