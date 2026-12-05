"use client";

import Image from "next/image";
import { ArrowUpRight, Film, Pause, Play, TriangleAlert } from "lucide-react";
import { ImageCardStrip } from "./image-card-strip";
import { ImageGridOverlay } from "./image-grid-overlay";
import { useEffect, useRef, useState } from "react";
import { getImageContentAssets, type WorkflowImageAsset, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { VIDEO_FINAL_CUT_EVENT } from "../hooks/canvas-video-final-cut";
import { useAssetDeliveryPreviewUrl } from "@/components/canvas/use-asset-delivery-preview";
import { Badge } from "@/components/ui/badge";

export function resolveImageAssets(node: WorkflowNode): WorkflowImageAsset[] {
  const content = node.content?.kind === "image" ? node.content : null;
  const contentAssets = getImageContentAssets(content?.urls);
  if (contentAssets.length) return contentAssets;

  const urls = [content?.url, content?.base64, ...(node.preview.assets ?? [])];
  const seen = new Set<string>();
  return urls.filter((url): url is string => {
    if (!url || seen.has(url)) return false;
    seen.add(url);
    return true;
  }).map((url) => ({ url }));
}
export function resolveImageSrcs(node: WorkflowNode): string[] {
  return resolveImageAssets(node).map((asset) => asset.url).filter(Boolean);
}
export function resolveVideoSrc(node: WorkflowNode): string | null {
  if (node.content?.kind === "video" && node.content.videoUrl) return node.content.videoUrl;
  return node.preview.assets?.[0] ?? null;
}

export function resolveAudioSrc(node: WorkflowNode): string | null {
  if (node.content?.kind === "audio") {
    if (node.content.audioUrl) return node.content.audioUrl;
    if (node.content.base64) {
      const mime = node.content.format?.includes("/") ? node.content.format : `audio/${node.content.format || "mpeg"}`;
      return node.content.base64.startsWith("data:") ? node.content.base64 : `data:${mime};base64,${node.content.base64}`;
    }
  }
  return node.preview.assets?.[0] ?? null;
}

export function ImageContentPreview({ srcs = [], assets, assetIds, projectId, nodeId, selectedIndex, onSelectIndex, onMediaDimensions }: {
  /** Legacy callers may still provide plain URLs. */
  srcs?: string[];
  assets?: WorkflowImageAsset[];
  /** 与 srcs 对位的项目资产 id（拖出卡牌建独立节点用）。 */
  assetIds?: string[];
  projectId?: string;
  nodeId?: string;
  /** 持久化主图序号（content.selectedIndex）。 */
  selectedIndex?: number;
  onSelectIndex?: (index: number) => void;
  onMediaDimensions?: (width: number, height: number) => void;
}) {
  const imageAssets = assets ?? srcs.map((url): WorkflowImageAsset => ({ url }));
  const [index, setIndex] = useState(() => Math.max(0, Math.min(selectedIndex ?? 0, Math.max(imageAssets.length - 1, 0))));
  const [expanded, setExpanded] = useState(false);
  const currentIndex = imageAssets.length ? Math.min(index, imageAssets.length - 1) : 0;
  const current = imageAssets[currentIndex];
  const delivery = useAssetDeliveryPreviewUrl(projectId, assetIds?.[currentIndex], current?.url ?? "");
  const reportedRef = useRef(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  // 缓存命中/已判定失败的图 React 挂载前就 complete（onLoad/onError 不触发）——挂载后补查：
  // 成功补报尺寸，失败补发 onError 走续签兜底。
  useEffect(() => {
    const el = imgRef.current;
    if (!el || !el.complete) return;
    if (el.naturalWidth > 0 && el.naturalHeight > 0) {
      delivery.onLoad();
      if (reportedRef.current) return;
      reportedRef.current = true;
      onMediaDimensions?.(el.naturalWidth, el.naturalHeight);
      return;
    }
    delivery.onError();
  }, [delivery.onError, delivery.onLoad, delivery.src, onMediaDimensions]);
  if (!imageAssets.length) {
    return (
      <div className="relative grid size-full place-items-center bg-surface-deep px-3 text-center" data-image-content-preview data-media-broken>
        <p className="text-xs leading-5 text-ink-floor">预览失效，请重新上传图片</p>
      </div>
    );
  }
  const active = current!;
  const currentStatus = active.status === "loading" || active.status === "error"
    ? active.status
    : delivery.failed
      ? "error"
      : delivery.retrying || !delivery.src
        ? "loading"
        : active.status ?? "success";
  const multi = imageAssets.length > 1;
  const pickPrimary = (i: number) => { setIndex(i); onSelectIndex?.(i); };
  return (
    <div
      className="relative size-full overflow-hidden bg-surface-deep"
      data-image-content-preview={multi ? undefined : true}
      data-image-carousel-preview={multi ? true : undefined}
    >
      {/* 扑克牌堆叠（默认态，主图之下）：右下偏移露出的牌边层；hover 淡出让位展开条。 */}
      {multi ? (
        <div className="pointer-events-none absolute inset-0 z-0" aria-hidden="true">
          {imageAssets.slice(0, 5).map((_, i) => (
            <span
              key={i}
              className="absolute inset-0 rounded-xl border border-line bg-surface-card shadow-card"
              style={{ transform: `translate(${(i + 1) * 5}px, ${(i + 1) * 3}px) rotate(${(i + 1) * 1.2}deg)`, zIndex: 5 - i }}
            />
          ))}
        </div>
      ) : null}
      <div className={`absolute inset-0 ${multi ? "z-10" : ""}`}>
        {currentStatus === "loading" ? (
          <div className="grid size-full animate-pulse place-items-center bg-surface-toolbar" data-image-asset-loading role="status" aria-label="图片正在加载">
            <span className="size-8 rounded-full border-2 border-ink/15 border-t-ink/60" />
          </div>
        ) : currentStatus === "error" ? (
          <div className="relative grid size-full place-items-center bg-surface-deep px-3 text-center" data-image-asset-error role="img" aria-label="图片加载失败">
            <Badge variant="outline" className="absolute right-2 top-2 grid size-6 place-items-center rounded-full border-accent-danger/40 bg-surface-node p-0 text-accent-danger">
              <TriangleAlert className="size-3.5" aria-hidden="true" />
            </Badge>
            <p className="text-xs leading-5 text-ink-floor">图片加载失败，请重新上传</p>
          </div>
        ) : (
          <Image
            key={`${currentIndex}_${delivery.src}`}
            ref={imgRef}
            src={delivery.src}
            alt=""
            fill
            sizes="350px"
            unoptimized
            className="object-cover"
            draggable={false}
            onError={delivery.onError}
            onLoad={(event) => {
              delivery.onLoad();
              // 节点按图片真实宽高比适配（width 350 基准），避免 object-cover 裁切构图。
              if (reportedRef.current) return;
              const el = event.currentTarget;
              if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                reportedRef.current = true;
                onMediaDimensions?.(el.naturalWidth, el.naturalHeight);
              }
            }}
          />
        )}
      </div>
      {multi ? (
        <>
          {/* ↗ N张 角标（NC-05）：点开独立 overlay 网格层；常驻可点，不再随 hover 淡出。 */}
          <button
            type="button"
            className="absolute right-1.5 top-1.5 z-20 inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-black/75 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white/90 backdrop-blur-sm transition hover:bg-black/90"
            aria-label={`展开全部 ${imageAssets.length} 张图片`}
            onClick={(event) => { event.stopPropagation(); setExpanded(true); }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <ArrowUpRight className="size-3" aria-hidden="true" />{imageAssets.length}张
          </button>
          <ImageCardStrip assets={imageAssets} index={currentIndex} assetIds={assetIds} projectId={projectId} nodeId={nodeId} onPick={pickPrimary} />
          {expanded ? (
            <ImageGridOverlay assets={imageAssets} index={currentIndex} assetIds={assetIds} projectId={projectId} onPick={pickPrimary} onClose={() => setExpanded(false)} />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** G14 草稿视频结果覆层：左上「草稿」标 + 右上「生成本编」→ 正片生成落新节点（草稿保留）。 */
export function DraftVideoResultPreview({ nodeId, children }: { nodeId: WorkflowNodeId; children: React.ReactNode }) {
  return (
    <div className="relative size-full" data-draft-result>
      {children}
      <span className="absolute left-2 top-2 rounded-full border border-line bg-surface-popover/90 px-2 py-0.5 text-[11px] font-semibold text-accent-warning shadow-sm backdrop-blur-sm" data-draft-badge>草稿</span>
      <button
        type="button"
        className="absolute right-2 top-2 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground shadow-sm transition hover:opacity-90"
        onClick={(event) => {
          event.stopPropagation();
          window.dispatchEvent(new CustomEvent(VIDEO_FINAL_CUT_EVENT, { detail: { nodeId } }));
        }}
      >生成本编</button>
    </div>
  );
}

export function VideoContentPreview({ src, poster, projectId, assetId, onVideoDimensions }: { src: string; poster?: string; projectId?: string; assetId?: string; onVideoDimensions?: (width: number, height: number) => void }) {
  const delivery = useAssetDeliveryPreviewUrl(projectId, assetId, src);
  const videoDimsRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pendingPlaybackRef = useRef<{ currentTime: number; playing: boolean } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  useEffect(() => { videoDimsRef.current = false; pendingPlaybackRef.current = null; setPlaying(false); setCurrentTime(0); setDuration(0); setBuffered(0); }, [src, assetId]);
  // 续签换源（主动/兜底共用）起点把播放进度记入 pending；新源 loadedmetadata 时恢复 currentTime+播放态。
  const liveRef = useRef({ currentTime: 0, playing: false });
  liveRef.current = { currentTime, playing };
  useEffect(() => {
    if (!delivery.refreshing) return;
    const el = videoRef.current;
    pendingPlaybackRef.current = {
      currentTime: el && Number.isFinite(el.currentTime) ? Math.max(el.currentTime, liveRef.current.currentTime) : liveRef.current.currentTime,
      playing: liveRef.current.playing || Boolean(el && !el.paused),
    };
  }, [delivery.refreshing]);
  if (delivery.failed) {
    return (
      <div className="relative grid size-full place-items-center bg-surface-deep px-3 text-center" data-video-content-preview data-media-broken>
        <div className="space-y-1">
          <Film className="mx-auto size-8 text-ink/15" aria-hidden="true" />
          <p className="text-xs leading-5 text-ink-floor">预览失效，请重新上传视频</p>
        </div>
      </div>
    );
  }
  const fmt = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}`;
  const seek = (event: React.MouseEvent<HTMLDivElement>) => {
    const el = videoRef.current;
    if (!el || !duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    el.currentTime = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * duration;
  };
  // 键盘 seek（WCAG 2.1.1）：进度条 role=slider，←→ 5s / ↑↓ 15s 步进，Home/End 到首尾。
  const seekByKeyboard = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const el = videoRef.current;
    if (!el || !duration) return;
    const step = event.key === "ArrowUp" || event.key === "ArrowDown" ? 15 : 5;
    let next: number | null = null;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.max(0, el.currentTime - step);
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.min(duration, el.currentTime + step);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = duration;
    if (next == null) return;
    event.preventDefault();
    el.currentTime = next;
    setCurrentTime(next);
  };

  return (
    <div className="relative size-full overflow-hidden bg-surface-deep" data-video-content-preview>
      <video
        key={assetId ?? src}
        ref={videoRef}
        src={delivery.src}
        poster={poster}
        playsInline
        preload="metadata"
        className="size-full object-contain"
        onLoadedMetadata={(event) => {
          delivery.onLoad();
          const el = event.currentTarget;
          setDuration(el.duration || 0);
          const pending = pendingPlaybackRef.current;
          if (pending) {
            const resumeAt = Math.min(pending.currentTime, el.duration || pending.currentTime);
            el.currentTime = resumeAt;
            setCurrentTime(resumeAt);
            if (!pending.playing) pendingPlaybackRef.current = null;
          }
          // 节点按视频真实宽高比定形（与图片 onLoad 同一条 adaptMediaNodeBox 路径）。
          if (videoDimsRef.current) return;
          if (el.videoWidth > 0 && el.videoHeight > 0) {
            videoDimsRef.current = true;
            onVideoDimensions?.(el.videoWidth, el.videoHeight);
          }
        }}
        onCanPlay={(event) => {
          const pending = pendingPlaybackRef.current;
          if (!pending?.playing) return;
          pendingPlaybackRef.current = null;
          void event.currentTarget.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
        }}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onProgress={(event) => { const el = event.currentTarget; if (el.buffered.length) setBuffered(el.buffered.end(el.buffered.length - 1)); }}
        onEnded={() => setPlaying(false)}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); const el = videoRef.current; if (!el) return; if (el.paused) { void el.play(); setPlaying(true); } else { el.pause(); setPlaying(false); } }}
        onError={delivery.onError}
      />
      {/* 自绘控制条：⏸ + 时间 + 双色进度（缓冲/已播），点击进度 seek（LibTV §五.20） */}
      <div className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-1.5 bg-gradient-to-t from-black/70 to-transparent px-1.5 pb-1 pt-3" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" className="grid size-6 shrink-0 place-items-center rounded-full text-white/90 hover:bg-white/15" aria-label={playing ? "暂停" : "播放"} onClick={() => { const el = videoRef.current; if (!el) return; if (el.paused) { void el.play(); setPlaying(true); } else { el.pause(); setPlaying(false); } }}>
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        </button>
        <div
          className="group relative h-3 min-w-0 flex-1 cursor-pointer"
          role="slider"
          tabIndex={0}
          aria-label="播放进度"
          aria-valuemin={0}
          aria-valuemax={duration || 0}
          aria-valuenow={Math.round(currentTime)}
          aria-valuetext={`${fmt(currentTime)} / ${fmt(duration)}`}
          onClick={seek}
          onKeyDown={seekByKeyboard}
        >
          <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 overflow-hidden rounded-full bg-white/20">
            <div className="absolute inset-y-0 left-0 bg-white/30" style={{ width: duration ? `${(buffered / duration) * 100}%` : 0 }} />
            <div className="absolute inset-y-0 left-0 bg-canvas-emphasis" style={{ width: duration ? `${(currentTime / duration) * 100}%` : 0 }} />
          </div>
        </div>
        {delivery.retrying ? <span className="shrink-0 rounded bg-white/15 px-1 text-[11px] text-white/85" role="status">恢复中…</span> : null}
        <span className="shrink-0 text-[11px] tabular-nums text-white/85">{fmt(currentTime)} / {fmt(duration)}</span>
      </div>
    </div>
  );
}
