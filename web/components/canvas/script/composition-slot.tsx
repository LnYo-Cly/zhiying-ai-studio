"use client";

import { useState } from "react";
import { Camera, Check, ImagePlus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";

/**
 * 镜头卡「构图参考」多选槽（G16）：选中集合写 shot.compositionRefNodeIds
 * （旧单选 compositionRefNodeId 只读兼容，不再写）。Popover 勾选切换不关闭；
 * 导演台截图懒升级为图片节点后追加引用；选中以 @ 形态 chip 展示（T3），dangling 显 @已失效。
 * 角色+场景+构图参考总资产 ≤4，超限（atCapacity）未选项置灰。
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

export function CompositionSlot({ value, imageOptions, directorCaptures, onPatch, atCapacity }: {
  value: string[] | undefined;
  imageOptions: CompositionImageOption[];
  directorCaptures: DirectorCaptureOption[];
  onPatch: (patch: { compositionRefNodeIds?: string[] }) => void;
  /** 角色+场景+构图已达参考上限：不可再选新项 */
  atCapacity?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [promoting, setPromoting] = useState<string | null>(null);
  const selected = value ?? [];

  const write = (next: string[]) => onPatch({ compositionRefNodeIds: next.length ? next : undefined });

  const toggle = (id: string) => {
    write(selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id]);
  };

  const pickCapture = async (cap: DirectorCaptureOption) => {
    setPromoting(cap.fileName);
    try {
      const nodeId = await promoteViaCanvas(cap.directorNodeId, { url: cap.url, fileName: cap.fileName });
      if (nodeId) { write([...selected, nodeId]); setOpen(false); }
      // 失败：listener 已 setBanner，保持弹层开着让用户重选
    } finally { setPromoting(null); }
  };

  const selectableImages = imageOptions.filter((o) => o.hasAsset);

  return (
    <div className="flex flex-wrap items-center gap-1" data-shot-composition={selected.length ? selected.join(",") : "empty"}>
      {selected.map((id) => {
        const opt = imageOptions.find((o) => o.id === id);
        // T3 @ 形态 chip：名称（节点 title）+ 微缩图；dangling 显 @已失效
        return (
          <button key={id} type="button" className="group inline-flex items-center gap-1 rounded-full border border-sky-400/30 bg-accent-info/10 px-2 py-px text-[10px] font-bold text-accent-info hover:bg-accent-info/20" onClick={() => toggle(id)} title={`${opt?.label ?? "引用已失效"}（点击移除）`} aria-label={`移除构图参考 ${opt?.label ?? id}`}>
            {opt?.url ? <DeliveryImage src={opt.url} alt="" className="size-3.5 shrink-0 rounded-sm object-cover" /> : null}
            <span className="max-w-24 truncate">@{opt?.label ?? "已失效"}</span>
            <X className="size-2.5 opacity-50 group-hover:opacity-100" />
          </button>
        );
      })}
      {atCapacity ? <span className="text-[9px] font-bold text-accent-warning" data-shot-composition-full>参考上限 4 张</span> : null}
      <Popover open={open} onOpenChange={(next) => !promoting && setOpen(next)}>
        <PopoverTrigger render={<button type="button" className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-2 py-0.5 text-[10px] text-ink-floor transition hover:border-accent-info/50 hover:text-accent-info" aria-label="添加构图参考" />}>
          <ImagePlus className="size-3" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0">
          <ScrollArea className="max-h-64">
            <div className="p-1.5">
              <p className="px-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-ink-floor">画布图片（可多选）</p>
              {selectableImages.length === 0 ? <p className="px-1 pb-1.5 text-[11px] text-ink-floor">暂无可引用的图片节点</p> : selectableImages.map((o) => {
                const isSel = selected.includes(o.id);
                return (
                  <button key={o.id} type="button" disabled={!isSel && atCapacity} className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-[12px] text-ink-soft transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40" onClick={() => toggle(o.id)}>
                    {isSel ? <Check className="size-3 shrink-0 text-accent-info" /> : <span className="size-3 shrink-0" />}
                    {o.url ? <DeliveryImage src={o.url} alt="" className="size-8 shrink-0 rounded object-cover" /> : <span className="size-8 shrink-0 rounded bg-surface-deep" />}
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  </button>
                );
              })}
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
