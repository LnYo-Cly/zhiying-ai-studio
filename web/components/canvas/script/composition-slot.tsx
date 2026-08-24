"use client";

import { useState } from "react";
import { Camera, ImagePlus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";

/**
 * 镜头卡「构图参考」槽：空态虚线槽 → Popover 选画布图片或导演台截图（截图懒升级
 * 为图片节点后引用）；已选显示 48px 缩略 + 来源名；引用节点已删显示失效灰槽。
 */

export type CompositionImageOption = { id: string; label: string; url?: string; hasAsset: boolean };
export type DirectorCaptureOption = { directorNodeId: string; directorTitle: string; fileName: string; url: string };

/** 派发到画布层监听（canvas-capture-promote）升级截图，等待 done 事件回传新节点 id。 */
function promoteViaCanvas(directorNodeId: string, capture: { url: string; fileName: string }): Promise<string | null> {
  return new Promise((resolve) => {
    const marker = `promote_${Date.now().toString(36)}`;
    const onDone = (e: Event) => {
      const d = (e as CustomEvent<{ marker?: string; nodeId?: string | null }>).detail;
      if (d?.marker !== marker) return;
      window.removeEventListener("zhiying:promote-capture-done", onDone);
      resolve(d.nodeId ?? null);
    };
    window.addEventListener("zhiying:promote-capture-done", onDone);
    window.dispatchEvent(new CustomEvent("zhiying:promote-capture", { detail: { marker, directorNodeId, capture } }));
    setTimeout(() => { window.removeEventListener("zhiying:promote-capture-done", onDone); resolve(null); }, 30_000);
  });
}

export function CompositionSlot({ value, imageOptions, directorCaptures, onPatch }: {
  value: string | undefined;
  imageOptions: CompositionImageOption[];
  directorCaptures: DirectorCaptureOption[];
  onPatch: (patch: { compositionRefNodeId?: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [promoting, setPromoting] = useState<string | null>(null);
  const selected = value ? imageOptions.find((o) => o.id === value) : undefined;

  const pickCapture = async (cap: DirectorCaptureOption) => {
    setPromoting(cap.fileName);
    try {
      const nodeId = await promoteViaCanvas(cap.directorNodeId, { url: cap.url, fileName: cap.fileName });
      if (nodeId) { onPatch({ compositionRefNodeId: nodeId }); setOpen(false); }
      // 失败：listener 已 setBanner，保持弹层开着让用户重选
    } finally { setPromoting(null); }
  };

  // 已选：缩略 + 来源名 + 清除；节点已删 → 失效灰槽（均可清除，不炸）
  if (value) {
    return (
      <div className="flex items-center gap-1.5" data-shot-composition={value}>
        {selected?.url ? (
          <img src={selected.url} alt="" className="size-12 shrink-0 rounded-md object-cover ring-1 ring-line-strong" />
        ) : (
          <span className="grid size-12 shrink-0 place-items-center rounded-md border border-dashed border-line bg-surface-deep text-center text-[9px] leading-3 text-ink-floor">引用已失效</span>
        )}
        <span className="min-w-0 max-w-40 truncate text-[11px] text-ink-muted">{selected?.label ?? "未知节点"}</span>
        <button type="button" className="grid size-4 shrink-0 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink" onClick={() => onPatch({ compositionRefNodeId: undefined })} aria-label="清除构图参考">
          <X className="size-3" />
        </button>
      </div>
    );
  }

  const selectableImages = imageOptions.filter((o) => o.hasAsset);
  return (
    <div data-shot-composition="empty">
      <Popover open={open} onOpenChange={(next) => !promoting && setOpen(next)}>
        <PopoverTrigger render={<button type="button" className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-2 py-0.5 text-[10px] text-ink-floor transition hover:border-sky-400/50 hover:text-sky-300" aria-label="添加构图参考" />}>
          <ImagePlus className="size-3" />构图参考
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0">
          <ScrollArea className="max-h-64">
            <div className="p-1.5">
              <p className="px-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-ink-floor">画布图片</p>
              {selectableImages.length === 0 ? <p className="px-1 pb-1.5 text-[11px] text-ink-floor">暂无可引用的图片节点</p> : selectableImages.map((o) => (
                <button key={o.id} type="button" className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-[12px] text-ink-soft transition hover:bg-surface-hover" onClick={() => { onPatch({ compositionRefNodeId: o.id }); setOpen(false); }}>
                  {o.url ? <img src={o.url} alt="" className="size-8 shrink-0 rounded object-cover" /> : <span className="size-8 shrink-0 rounded bg-surface-deep" />}
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                </button>
              ))}
              {directorCaptures.length > 0 ? (
                <>
                  <p className="px-1 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-wider text-ink-floor">导演台截图</p>
                  {directorCaptures.map((cap, i) => (
                    <button key={`${cap.directorNodeId}:${i}`} type="button" disabled={promoting != null} className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-[12px] text-ink-soft transition hover:bg-surface-hover disabled:opacity-50" onClick={() => void pickCapture(cap)}>
                      <img src={cap.url} alt="" className="size-8 shrink-0 rounded object-cover" />
                      <span className="min-w-0 flex-1 truncate">{cap.fileName}</span>
                      {promoting === cap.fileName ? <span className="size-3 shrink-0 animate-spin rounded-full border-2 border-line border-t-ink-soft" /> : <Badge variant="secondary" className="h-4 gap-0.5 px-1 text-[9px]"><Camera className="size-2.5" />导演台</Badge>}
                    </button>
                  ))}
                </>
              ) : null}
            </div>
          </ScrollArea>
        </PopoverContent>
      </Popover>
    </div>
  );
}
