import { api, apiUploadWithProgress } from "@/lib/auth/auth-client";

/**
 * W3b 五步上传握手:① Web Crypto SHA-256 ② initiate 判重(命中秒传)
 * ③ multipart PUT 字节(服务端代理落存储)④ complete 幂等置 ready +
 * 客户端提取的媒体元数据 ⑤ 返回文件摘要。中断重试安全:initiate/PUT/complete
 * 均幂等——后端以 (asset, contentHash, kind) 为引用行幂等键。
 */

export type ClientMediaMetadata = {
  durationSeconds?: number;
  widthPx?: number;
  heightPx?: number;
};

export type UploadedAssetFile = { fileId: string; deliveryUrl?: string | null };

type InitiateResponse = { status?: string; fileId?: string; deliveryUrl?: string | null };

/** ① 客户端 SHA-256(Web Crypto)。环境不支持时返回 null,调用方退化为直传。 */
export async function sha256HexOfBlob(blob: Blob): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 客户端媒体元数据:<video>/<img>/<audio> 元素探测;失败/超时静默返回空,不阻塞上传。 */
export function extractClientMediaMetadata(blob: Blob, timeoutMs = 5000): Promise<ClientMediaMetadata> {
  const type = blob.type.split("/")[0];
  if (type !== "video" && type !== "image" && type !== "audio") return Promise.resolve({});
  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") {
    return Promise.resolve({});
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const done = (meta: ClientMediaMetadata) => {
      URL.revokeObjectURL(url);
      resolve(meta);
    };
    const timer = setTimeout(() => done({}), timeoutMs);
    const finish = (meta: ClientMediaMetadata) => {
      clearTimeout(timer);
      done(meta);
    };
    if (type === "image") {
      const img = new Image();
      img.onload = () => finish({ widthPx: img.naturalWidth || undefined, heightPx: img.naturalHeight || undefined });
      img.onerror = () => finish({});
      img.src = url;
      return;
    }
    const el = document.createElement(type) as HTMLVideoElement | HTMLAudioElement;
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      const meta: ClientMediaMetadata = {};
      if (Number.isFinite(el.duration)) meta.durationSeconds = Math.round(el.duration * 100) / 100;
      const v = el as HTMLVideoElement;
      if (v.videoWidth) {
        meta.widthPx = v.videoWidth;
        meta.heightPx = v.videoHeight;
      }
      finish(meta);
    };
    el.onerror = () => finish({});
    el.src = url;
  });
}

/** 直传(③ 字节步,也用作无 crypto.subtle 环境的兜底):multipart POST。 */
async function putAssetFileBytes(
  projectId: string,
  assetId: string,
  blob: Blob,
  fileName: string,
  kind: string,
  onProgress?: (fraction: number) => void,
): Promise<UploadedAssetFile> {
  const form = new FormData();
  form.append("file", blob, fileName);
  const url = `/api/v1/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}/files?kind=${encodeURIComponent(kind)}`;
  let value: { fileId?: string; deliveryUrl?: string | null };
  if (onProgress) {
    const uploaded = await apiUploadWithProgress<{ fileId?: string; deliveryUrl?: string | null }>(url, form, onProgress);
    value = uploaded ?? {};
  } else {
    value = await api<{ fileId?: string; deliveryUrl?: string | null }>(url, { method: "POST", formData: form });
  }
  return { fileId: String(value.fileId ?? ""), deliveryUrl: value.deliveryUrl };
}

/**
 * 五步握手上传。哈希不可用(旧环境)时退化为单次直传;
 * 判重命中跳过字节步直接拿 ready 文件。
 */
export async function uploadAssetFileWithHandshake(
  projectId: string,
  assetId: string,
  blob: Blob,
  fileName: string,
  kind = "original",
  onProgress?: (fraction: number) => void,
): Promise<UploadedAssetFile> {
  const base = `/api/v1/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}/files`;
  const contentHash = await sha256HexOfBlob(blob);
  if (!contentHash) {
    return putAssetFileBytes(projectId, assetId, blob, fileName, kind, onProgress);
  }

  const initiate = await api<InitiateResponse>(`${base}/initiate`, {
    method: "POST",
    body: {
      contentHash,
      fileName,
      contentType: blob.type || "application/octet-stream",
      sizeBytes: blob.size,
      kind,
    },
  });
  if (initiate.status === "ready" && initiate.fileId) {
    onProgress?.(1);
    return { fileId: initiate.fileId, deliveryUrl: initiate.deliveryUrl };
  }

  const uploaded = await putAssetFileBytes(projectId, assetId, blob, fileName, kind, onProgress);
  const metadata = await extractClientMediaMetadata(blob);
  const completed = await api<{ fileId?: string; deliveryUrl?: string | null }>(`${base}/complete`, {
    method: "POST",
    body: { contentHash, kind, fileName, metadata },
  });
  return { fileId: String(completed.fileId ?? uploaded.fileId), deliveryUrl: completed.deliveryUrl ?? uploaded.deliveryUrl };
}
