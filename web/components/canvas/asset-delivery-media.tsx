"use client";

import type { AudioHTMLAttributes, ImgHTMLAttributes, ReactNode, Ref, SyntheticEvent, VideoHTMLAttributes } from "react";
import { useCallback, useEffect, useRef } from "react";
import { useAssetDeliveryPreviewUrl } from "./use-asset-delivery-preview";

type DeliveryProps = {
  /** 项目资产引用；缺省时从 canonical 签名投递 URL 反推（因此调用方通常只需传 src）。 */
  projectId?: string;
  assetId?: string;
  src: string;
  /** src 为空或续签失败后的占位（不给时渲染空）。 */
  fallback?: ReactNode;
};

/** 带签名地址续签的 <img>：临近过期主动重签，加载失败强制重签一次，再失败回落 fallback。 */
export function DeliveryImage({ projectId, assetId, src, fallback, onLoad, onError, ref, ...rest }: DeliveryProps & Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { ref?: Ref<HTMLImageElement> }) {
  const delivery = useAssetDeliveryPreviewUrl(projectId, assetId, src);
  if (!delivery.src || delivery.failed) return <>{fallback ?? null}</>;
  return (
    <img
      {...rest}
      ref={ref}
      src={delivery.src}
      onError={(event) => { delivery.onError(); onError?.(event); }}
      onLoad={(event) => { delivery.onLoad(); onLoad?.(event); }}
    />
  );
}

/** 换源重挂时把「当前播放位置 + 是否正在播」留给 loadedmetadata 恢复（续签不丢进度）。 */
function usePlaybackRecovery<T extends HTMLVideoElement | HTMLAudioElement>(refreshing: boolean, forwardedRef: Ref<T> | undefined) {
  const pending = useRef<{ time: number; playing: boolean } | null>(null);
  const mediaRef = useRef<T | null>(null);
  const setRef = useCallback((el: T | null) => {
    mediaRef.current = el;
    if (typeof forwardedRef === "function") forwardedRef(el);
    else if (forwardedRef) forwardedRef.current = el;
  }, [forwardedRef]);
  // 临近过期的主动续签不走 error 事件：refreshing 边沿直接从元素捕获。
  useEffect(() => {
    const media = mediaRef.current;
    if (!refreshing || pending.current || !media) return;
    pending.current = { time: media.currentTime, playing: !media.paused && !media.ended };
  }, [refreshing]);
  const capture = (event: SyntheticEvent<T>) => {
    const media = event.currentTarget;
    pending.current = { time: media.currentTime, playing: !media.paused && !media.ended };
  };
  const restore = (event: SyntheticEvent<T>) => {
    const saved = pending.current;
    pending.current = null;
    if (!saved || !saved.time && !saved.playing) return;
    const media = event.currentTarget;
    try { media.currentTime = saved.time; } catch { /* 元数据未就绪时 seek 由浏览器排队或拒绝 */ }
    if (saved.playing) void media.play().catch(() => undefined);
  };
  return { setRef, capture, restore };
}

/** 带签名地址续签的 <video>（loadedmetadata 视为加载成功回执；换源保留播放进度）。 */
export function DeliveryVideo({ projectId, assetId, src, fallback, onLoadedMetadata, onError, ref, ...rest }: DeliveryProps & Omit<VideoHTMLAttributes<HTMLVideoElement>, "src"> & { ref?: Ref<HTMLVideoElement> }) {
  const delivery = useAssetDeliveryPreviewUrl(projectId, assetId, src);
  const playback = usePlaybackRecovery<HTMLVideoElement>(delivery.refreshing, ref);
  if (!delivery.src || delivery.failed) return <>{fallback ?? null}</>;
  return (
    <video
      {...rest}
      ref={playback.setRef}
      src={delivery.src}
      onError={(event) => { playback.capture(event); delivery.onError(); onError?.(event); }}
      onLoadedMetadata={(event) => { delivery.onLoad(); playback.restore(event); onLoadedMetadata?.(event); }}
    />
  );
}

/** 带签名地址续签的 <audio>（loadedmetadata 视为加载成功回执；换源保留播放进度）。 */
export function DeliveryAudio({ projectId, assetId, src, fallback, onLoadedMetadata, onError, ref, ...rest }: DeliveryProps & Omit<AudioHTMLAttributes<HTMLAudioElement>, "src"> & { ref?: Ref<HTMLAudioElement> }) {
  const delivery = useAssetDeliveryPreviewUrl(projectId, assetId, src);
  const playback = usePlaybackRecovery<HTMLAudioElement>(delivery.refreshing, ref);
  if (!delivery.src || delivery.failed) return <>{fallback ?? null}</>;
  return (
    <audio
      {...rest}
      ref={playback.setRef}
      src={delivery.src}
      onError={(event) => { playback.capture(event); delivery.onError(); onError?.(event); }}
      onLoadedMetadata={(event) => { delivery.onLoad(); playback.restore(event); onLoadedMetadata?.(event); }}
    />
  );
}
