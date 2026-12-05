"use client";

import { Download, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import type { WorkflowImageAsset } from "@/lib/zhiying/workflow-model";
import { useAssetDeliveryPreviewUrl } from "@/components/canvas/use-asset-delivery-preview";

/**
 * 多图卡牌展开条（hover 节点时显示）：横排小卡——点选主图 / 单张下载 /
 * 拖到画布空白拆为独立节点（dataTransfer 携带 assetId + 来源 nodeId）。
 */
export function ImageCardStrip({ assets, index, assetIds, projectId, nodeId, onPick }: {
  assets: WorkflowImageAsset[];
  index: number;
  assetIds?: string[];
  projectId?: string;
  nodeId?: string;
  onPick: (index: number) => void;
}) {
  return (
    <div
      className="absolute inset-x-0 bottom-0 z-20 flex translate-y-1 items-end gap-1.5 bg-gradient-to-t from-surface-deep/95 via-surface-deep/75 to-transparent px-2 pb-1.5 pt-6 opacity-0 transition-[transform,opacity] duration-200 group-hover/node:translate-y-0 group-hover/node:opacity-100"
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      data-image-card-strip
    >
      {assets.map((asset, i) => (
        <StripThumb
          key={`${i}_${asset.url.slice(0, 24)}_${asset.status ?? (asset.url ? "success" : "loading")}`}
          asset={asset}
          index={i}
          selected={i === index}
          assetId={assetIds?.[i]}
          projectId={projectId}
          nodeId={nodeId}
          onPick={onPick}
        />
      ))}
    </div>
  );
}

function StripThumb({ asset, index, selected, assetId, projectId, nodeId, onPick }: {
  asset: WorkflowImageAsset;
  index: number;
  selected: boolean;
  assetId?: string;
  projectId?: string;
  nodeId?: string;
  onPick: (index: number) => void;
}) {
  const i = index;
  const delivery = useAssetDeliveryPreviewUrl(projectId, assetId, asset.url);
  const url = delivery.failed ? "" : delivery.src;
  const status = asset.status ?? (asset.url ? "success" : "loading");
  const isError = status === "error" || delivery.failed;
  const isLoading = !isError && (status === "loading" || !url);
  const dispatchAssetAction = (action: "retry" | "delete") => {
    if (!nodeId) return;
    window.dispatchEvent(new CustomEvent(
      action === "retry" ? "zhiying:canvas-retry-image" : "zhiying:canvas-delete-image",
      { detail: { nodeId, index: i } },
    ));
  };
  return (
    <div
      className={`group/card relative size-14 shrink-0 cursor-grab overflow-hidden rounded-md transition-[transform,box-shadow] duration-150 hover:z-10 hover:-translate-y-1 hover:shadow-[0_4px_12px_rgba(0,0,0,0.45)] active:cursor-grabbing ${selected ? "ring-2 ring-ink/80" : "ring-1 ring-ink/20"} ${isError ? "bg-accent-danger/10" : "bg-surface-node"}`}
      draggable={Boolean(assetId)}
      title={isError ? `第 ${i + 1} 张生成失败` : `第 ${i + 1} 张：点击设为主图；拖到画布空白拆为独立节点`}
      onDragStart={(event) => {
        if (!assetId || !url) return;
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData("application/x-zhiying-asset", assetId);
        event.dataTransfer.setData("text/x-zhiying-asset-kind", "image");
        if (nodeId) event.dataTransfer.setData("text/x-zhiying-source-node", nodeId);
      }}
    >
      {isLoading ? (
        <div className="grid size-full animate-pulse place-items-center bg-surface-toolbar" aria-label={`第 ${i + 1} 张生成中`}>
          <span className="size-4 rounded-full border-2 border-ink/15 border-t-ink/60" />
        </div>
      ) : url ? (
        <img src={url} alt={`第 ${i + 1} 张`} className="pointer-events-none size-full object-cover" draggable={false} onError={delivery.onError} onLoad={delivery.onLoad} />
      ) : null}
      {isError ? (
        <span className="pointer-events-none absolute right-0 top-0 grid size-5 place-items-center rounded-bl bg-accent-danger/90 text-white" title={asset.errorDetails || "生成失败"}>
          <TriangleAlert className="size-3" aria-hidden="true" />
        </span>
      ) : null}
      {selected ? <span className="pointer-events-none absolute left-0.5 top-0.5 rounded bg-primary px-1 py-px text-[11px] font-semibold leading-none text-primary-foreground">主图</span> : null}
      {isError ? (
        <div className="absolute inset-x-0 bottom-0 z-10 hidden items-center justify-center gap-1 bg-black/70 px-1 py-1 group-hover/card:flex">
          <button
            type="button"
            className="grid size-5 place-items-center rounded text-white/85 hover:bg-white/15"
            aria-label={`重试第 ${i + 1} 张`}
            title={asset.errorDetails || "重试"}
            onClick={(event) => { event.stopPropagation(); dispatchAssetAction("retry"); }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <RefreshCw className="size-3" />
          </button>
          <button
            type="button"
            className="grid size-5 place-items-center rounded text-white/85 hover:bg-white/15"
            aria-label={`删除第 ${i + 1} 张`}
            title="删除"
            onClick={(event) => { event.stopPropagation(); dispatchAssetAction("delete"); }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <Trash2 className="size-3" />
          </button>
        </div>
      ) : url ? (
        <button
          type="button"
          className="absolute right-0.5 top-0.5 z-10 hidden size-5 place-items-center rounded bg-black/75 text-white/85 transition hover:bg-black/85 group-hover/card:grid"
          aria-label={`下载第 ${i + 1} 张`}
          onClick={(event) => { event.stopPropagation(); window.open(url, "_blank"); }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <Download className="size-3" />
        </button>
      ) : null}
      <button
        type="button"
        className="absolute inset-0 z-0"
        aria-label={`设第 ${i + 1} 张为主图`}
        disabled={isLoading}
        onClick={(event) => { event.stopPropagation(); if (!isLoading) onPick(i); }}
        onPointerDown={(event) => event.stopPropagation()}
      />
    </div>
  );
}
