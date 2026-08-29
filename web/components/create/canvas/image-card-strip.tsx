"use client";

import { Download } from "lucide-react";

/**
 * 多图卡牌展开条（hover 节点时显示）：横排小卡——点选主图 / 单张下载 /
 * 拖到画布空白拆为独立节点（dataTransfer 携带 assetId + 来源 nodeId）。
 */
export function ImageCardStrip({ live, index, assetIds, nodeId, onPick }: {
  live: string[];
  index: number;
  assetIds?: string[];
  nodeId?: string;
  onPick: (index: number) => void;
}) {
  return (
    <div
      className="absolute inset-x-0 bottom-0 z-20 flex translate-y-1 items-end gap-1.5 bg-black/60 px-2 pb-1.5 pt-6 opacity-0 backdrop-blur-[3px] transition-all duration-200 group-hover/node:translate-y-0 group-hover/node:opacity-100"
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      data-image-card-strip
    >
      {live.map((src, i) => {
        const assetId = assetIds?.[i];
        return (
          <div
            key={`${i}_${src.slice(0, 24)}`}
            className={`group/card relative size-14 shrink-0 cursor-grab overflow-hidden rounded-md transition-all duration-150 hover:z-10 hover:-translate-y-1 hover:shadow-[0_4px_12px_rgba(0,0,0,0.45)] active:cursor-grabbing ${i === index ? "ring-2 ring-white/85" : "ring-1 ring-white/25"}`}
            draggable={Boolean(assetId)}
            title={`第 ${i + 1} 张：点击设为主图；拖到画布空白拆为独立节点`}
            onDragStart={(event) => {
              if (!assetId) return;
              event.dataTransfer.effectAllowed = "copy";
              event.dataTransfer.setData("application/x-zhiying-asset", assetId);
              event.dataTransfer.setData("text/x-zhiying-asset-kind", "image");
              if (nodeId) event.dataTransfer.setData("text/x-zhiying-source-node", nodeId);
            }}
          >
            <img src={src} alt={`第 ${i + 1} 张`} className="pointer-events-none size-full object-cover" draggable={false} />
            {i === index ? <span className="pointer-events-none absolute left-0.5 top-0.5 rounded bg-white/85 px-1 text-[8px] font-black text-black">主图</span> : null}
            <button
              type="button"
              className="absolute right-0.5 top-0.5 hidden size-5 place-items-center rounded bg-black/60 text-white/85 backdrop-blur-[2px] transition hover:bg-black/80 group-hover/card:grid"
              aria-label={`下载第 ${i + 1} 张`}
              onClick={(e) => { e.stopPropagation(); window.open(src, "_blank"); }}
            >
              <Download className="size-3" />
            </button>
            <button
              type="button"
              className="absolute inset-0"
              aria-label={`设第 ${i + 1} 张为主图`}
              onClick={(e) => { e.stopPropagation(); onPick(i); }}
            />
          </div>
        );
      })}
    </div>
  );
}
