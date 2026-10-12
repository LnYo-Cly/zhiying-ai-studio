import { api } from "@/lib/auth/auth-client";

/**
 * 音轨提取 API v1 前端封装（契约：harness/standards/contracts/audio-extract-v1.md）。
 * POST 同步执行：仅视频资产、仅 owner；ffmpeg 不可用时 503 audio_extract_unavailable。
 */
export type ExtractedAudio = {
  assetId: string;
  deliveryUrl?: string | null;
};

export async function requestAudioExtract(assetId: string): Promise<ExtractedAudio> {
  return api<ExtractedAudio>(`/api/v1/assets/${encodeURIComponent(assetId)}/extract-audio`, {
    method: "POST",
    body: {},
  });
}
