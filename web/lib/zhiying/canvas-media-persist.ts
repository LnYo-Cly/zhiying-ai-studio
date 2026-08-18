// 画布本地媒体 → RustFS（S3）持久化 + assetIds hydrate。
import { api } from "@/lib/auth/auth-client";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";

export type PersistedMedia = {
  url: string;
  assetId?: string;
};

/** 本地 File 上传到项目资产（multipart → RustFS），返回可访问 deliveryUrl。 */
export async function persistCanvasMediaFile(
  projectId: string,
  file: File,
  kind: "image" | "video" | "audio",
): Promise<PersistedMedia> {
  const assetType = kind === "image" ? "reference_image" : kind === "video" ? "video" : "audio";
  const created = await createProjectAsset(projectId, {
    type: assetType,
    name: (file.name || `${kind}-upload`).slice(0, 120),
    tags: ["canvas-upload", kind],
    metadata: { source: "canvas_upload", mimeType: file.type || undefined },
  });
  const uploaded = await uploadProjectAssetFile(projectId, created.assetId, file, file.name || `${kind}.bin`);
  const url = (uploaded.deliveryUrl || created.deliveryUrl || "").trim();
  if (!url) throw new Error("存储未返回可访问地址");
  return { url, assetId: created.assetId };
}

/** 兼容 director-desk：base64 → /api/v1/storage/upload-base64 */
export async function uploadBase64ToStorage(input: {
  base64: string;
  contentType: string;
  kind: string;
  projectId: string;
}): Promise<string> {
  const data = await api<{ ok?: boolean; url?: string; error?: string }>("/api/v1/storage/upload-base64", {
    method: "POST",
    body: input,
  });
  const url = typeof data?.url === "string" ? data.url.trim() : "";
  if (data?.ok !== true || !url) {
    throw new Error(typeof data?.error === "string" ? data.error : "存储上传失败");
  }
  return url;
}

/** 按 assetId 拉 deliveryUrl（生成回写 hydrate）。 */
export async function resolveAssetDeliveryUrls(projectId: string, assetIds: string[]): Promise<string[]> {
  const urls: string[] = [];
  for (const assetId of assetIds) {
    if (!assetId) continue;
    try {
      const asset = await api<{ deliveryUrl?: string | null; previewUri?: string | null; storageUri?: string | null; files?: Array<{ deliveryUrl?: string | null }> }>(
        `/api/v1/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}`,
      );
      const fromFiles = asset.files?.map((f) => f.deliveryUrl).find((u): u is string => Boolean(u && u.trim()));
      const url = (asset.deliveryUrl || fromFiles || asset.previewUri || asset.storageUri || "").trim();
      if (url) urls.push(url);
    } catch {
      // skip broken asset
    }
  }
  return urls;
}
