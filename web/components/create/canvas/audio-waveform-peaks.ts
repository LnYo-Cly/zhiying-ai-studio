"use client";

import { AUDIO_WAVEFORM_BUCKETS, resamplePeaks } from "@/lib/zhiying/audio-waveform";

/**
 * 音频峰值解码与内存缓存（Y11c-2 K10）。
 * 走平台原生 Web Audio（fetch + decodeAudioData），不引入依赖；
 * 解码失败/跨域/无 Web Audio（jsdom、老浏览器）一律返回 null，调用方静默退回播放器。
 */

const peakCache = new Map<string, number[]>();
const pending = new Map<string, Promise<number[] | null>>();

/** 缓存键：有资产 id 用它（签名 URL 每 300s 换 token，不能当键）；没有才回落到去 query 的路径。 */
export function waveformCacheKey(assetId: string | undefined, url: string): string {
  return assetId || url.split("?")[0];
}

export function readCachedAudioPeaks(key: string): number[] | null {
  return peakCache.get(key) ?? null;
}

async function decodeAudioPeaks(url: string, buckets: number): Promise<number[] | null> {
  if (typeof window === "undefined" || typeof window.AudioContext === "undefined") return null;
  const response = await fetch(url);
  if (!response.ok) return null;
  const bytes = await response.arrayBuffer();
  const context = new window.AudioContext();
  try {
    const buffer = await context.decodeAudioData(bytes);
    return resamplePeaks(buffer.getChannelData(0), buckets);
  } finally {
    void context.close();
  }
}

/** 解码并缓存峰值；同一键的并发请求共享一次解码。失败返回 null（不缓存，下次重进节点可重试）。 */
export async function loadAudioPeaks(key: string, url: string, buckets: number = AUDIO_WAVEFORM_BUCKETS): Promise<number[] | null> {
  const cached = peakCache.get(key);
  if (cached) return cached;
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const task = decodeAudioPeaks(url, buckets)
    .then((peaks) => {
      if (peaks) peakCache.set(key, peaks);
      return peaks;
    })
    .catch(() => null)
    .finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}
