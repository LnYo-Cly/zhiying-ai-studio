import { createProjectAsset, uploadProjectAssetFile } from "./library-asset-api";

/**
 * 前端截帧：video 元素 seek 到尾帧前 margin 秒 → canvas → PNG Blob。
 * URL 统一走 /api/backend 代理（同源），crossOrigin 不设。
 */

/** seek 目标时间 = duration - margin，钳到 ≥0（纯函数，单测覆盖）。 */
export function lastFrameSeekTime(durationSeconds: number, margin = 0.15): number {
  return Number.isFinite(durationSeconds) ? Math.max(0, durationSeconds - margin) : 0;
}

export function extractLastFrame(videoUrl: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    const cleanup = () => { video.removeAttribute("src"); video.load(); };
    const fail = (reason: string) => { cleanup(); reject(new Error(reason)); };
    video.onloadedmetadata = () => {
      try { video.currentTime = lastFrameSeekTime(video.duration); } catch { fail("视频时长不可用"); }
    };
    video.onseeked = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 1280;
        canvas.height = video.videoHeight || 720;
        canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => (blob ? (cleanup(), resolve(blob)) : fail("帧导出失败")), "image/png");
      } catch (error) {
        fail(error instanceof Error ? error.message : "帧导出失败");
      }
    };
    video.onerror = () => fail("视频加载失败（编解码或跨源）");
    video.src = videoUrl;
  });
}

/** 截帧上传为 reference_image（role: last-frame，承接上镜首帧参考）。 */
export async function uploadFrameAsset(projectId: string, blob: Blob, fileName = "last-frame.png"): Promise<string> {
  const asset = await createProjectAsset(projectId, {
    type: "reference_image",
    name: fileName,
    metadata: { role: "last-frame" },
  });
  await uploadProjectAssetFile(projectId, asset.assetId, blob, fileName, "original");
  return asset.assetId;
}
