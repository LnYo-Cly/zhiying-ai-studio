"use client";

import { Download, Sparkles, TriangleAlert } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { WorkflowImageAsset } from "@/lib/zhiying/workflow-model";
import { useAssetDeliveryPreviewUrl } from "@/components/canvas/use-asset-delivery-preview";

/**
 * 多图展开层（LibTV NC-05）：独立于节点的 Dialog overlay——黑底网格平铺全部
 * 生成结果；非主图卡提供 下载/设为主图，主图卡提供 下载/收起。
 * ESC / 点遮罩 / 收起均关闭，不触碰画布与节点几何。
 */
export function ImageGridOverlay({ assets, index, assetIds, projectId, onPick, onClose }: {
  assets: WorkflowImageAsset[];
  index: number;
  assetIds?: string[];
  projectId?: string;
  onPick: (index: number) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        showCloseButton
        data-image-grid-overlay
        className="max-h-[88vh] w-[min(760px,92vw)] gap-3 border-line-strong bg-surface-deep/95 p-4 backdrop-blur-md sm:max-w-[92vw]"
      >
        <DialogTitle className="text-sm font-semibold text-ink">
          全部图片 · {assets.length} 张
        </DialogTitle>
        <div className={`grid grid-cols-2 gap-3 overflow-y-auto ${assets.length > 4 ? "sm:grid-cols-3" : ""}`}>
          {assets.map((asset, i) => (
            <GridCell
              key={`${i}_${asset.url.slice(0, 24)}_${asset.status ?? (asset.url ? "success" : "loading")}`}
              asset={asset}
              index={i}
              isPrimary={i === index}
              assetId={assetIds?.[i]}
              projectId={projectId}
              onPick={onPick}
              onClose={onClose}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function GridCell({ asset, index, isPrimary, assetId, projectId, onPick, onClose }: {
  asset: WorkflowImageAsset;
  index: number;
  isPrimary: boolean;
  assetId?: string;
  projectId?: string;
  onPick: (index: number) => void;
  onClose: () => void;
}) {
  const i = index;
  const delivery = useAssetDeliveryPreviewUrl(projectId, assetId, asset.url);
  const url = delivery.failed ? "" : delivery.src;
  const status = asset.status ?? (asset.url ? "success" : "loading");
  const isError = status === "error" || delivery.failed;
  const isLoading = !isError && (status === "loading" || !url);
  return (
    <div
      data-image-grid-cell
      className={`relative aspect-square overflow-hidden rounded-lg ${isError ? "bg-accent-danger/10" : "bg-surface-deep"} ${isPrimary ? "ring-2 ring-canvas-emphasis" : "ring-1 ring-line"}`}
    >
      {isLoading ? (
        <div className="grid size-full animate-pulse place-items-center bg-surface-toolbar" aria-label={`第 ${i + 1} 张生成中`}>
          <span className="size-6 rounded-full border-2 border-ink/15 border-t-ink/60" />
        </div>
      ) : isError ? (
        <div className="grid size-full place-items-center text-accent-danger" title={asset.errorDetails || "生成失败"}>
          <TriangleAlert className="size-8" aria-hidden="true" />
          <span className="sr-only">第 {i + 1} 张生成失败</span>
        </div>
      ) : (
        <img
          src={url}
          alt={`第 ${i + 1} 张`}
          className="absolute inset-0 size-full object-cover"
          draggable={false}
          onError={delivery.onError}
          onLoad={delivery.onLoad}
        />
      )}
      {isPrimary ? (
        <span className="pointer-events-none absolute left-1.5 top-1.5 rounded bg-primary px-1.5 py-0.5 text-[11px] font-semibold leading-none text-primary-foreground">主图</span>
      ) : null}
      {!isLoading && !isError ? (
        <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
          <button
            type="button"
            className="flex items-center gap-1 rounded-full border border-line/60 bg-surface-toolbar/90 px-2 py-1 text-[11px] font-medium text-ink backdrop-blur-sm transition hover:bg-surface-hover"
            aria-label={`下载第 ${i + 1} 张`}
            onClick={() => window.open(url, "_blank")}
          >
            <Download className="size-3" aria-hidden="true" />下载
          </button>
          {isPrimary ? (
            <button
              type="button"
              className="flex items-center gap-1 rounded-full border border-line/60 bg-surface-toolbar/90 px-2 py-1 text-[11px] font-medium text-ink backdrop-blur-sm transition hover:bg-surface-hover"
              aria-label="收起图片网格"
              onClick={onClose}
            >
              <Sparkles className="size-3" aria-hidden="true" />收起
            </button>
          ) : (
            <button
              type="button"
              className="flex items-center gap-1 rounded-full border border-line/60 bg-surface-toolbar/90 px-2 py-1 text-[11px] font-medium text-ink backdrop-blur-sm transition hover:bg-surface-hover"
              aria-label={`设第 ${i + 1} 张为主图`}
              onClick={() => onPick(i)}
            >
              设为主图
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
