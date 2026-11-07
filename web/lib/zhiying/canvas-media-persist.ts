// 画布本地媒体 → RustFS（S3）持久化 + assetIds hydrate。
import { api } from "@/lib/auth/auth-client";
import { storageScope } from "@/lib/zhiying/local-storage-scope";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";
import {
  getImageContentAssets,
  getImageContentStatus,
  type VideoReference,
  type WorkflowDocument,
  type WorkflowImageAssetValue,
  type WorkflowNode,
} from "@/lib/zhiying/workflow-model";

export type PersistedMedia = {
  url: string;
  assetId?: string;
};

type CachedDeliveryUrl = { url: string; expiresAt: number };
export type AssetDeliveryResolveOptions = { forceRefresh?: boolean };

const deliveryUrlCache = new Map<string, CachedDeliveryUrl>();
const deliveryUrlRequests = new Map<string, Promise<string>>();
const DELIVERY_REFRESH_MARGIN_MS = 30_000;

function deliveryExpiresAt(url: string): number | null {
  const expiry = /[?&]expires=(\d+)/.exec(url);
  return expiry && /[?&]signature=[^&]+/.test(url) ? Number(expiry[1]) * 1000 : null;
}

export function isAssetDeliveryUrlExpiring(url: string): boolean {
  const expiresAt = deliveryExpiresAt(url);
  return expiresAt !== null && expiresAt <= Date.now() + DELIVERY_REFRESH_MARGIN_MS;
}

/** 从 canonical 签名投递地址反推稳定资产引用；非投递 URL 返回 null。 */
export function deliveryRefFromUrl(url: string): { projectId: string; assetId: string } | null {
  if (deliveryExpiresAt(url) === null) return null;
  const pathname = new URL(url, "http://localhost").pathname;
  const match = /\/(?:api\/backend\/)?api\/v1\/projects\/([^/]+)\/assets\/([^/]+)\/files\/[^/]+\/content$/.exec(pathname);
  return match ? { projectId: decodeURIComponent(match[1]), assetId: decodeURIComponent(match[2]) } : null;
}

function assetIdFromDeliveryUrl(url: string): string {
  return deliveryRefFromUrl(url)?.assetId ?? "";
}

function deliveryCacheKey(projectId: string, assetId: string): string {
  return `${storageScope()}\u0000${projectId}\u0000${assetId}`;
}

function rememberDeliveryUrl(projectId: string, assetId: string, rawUrl: string): void {
  const expiresAt = deliveryExpiresAt(rawUrl);
  const key = deliveryCacheKey(projectId, assetId);
  if (expiresAt === null) {
    deliveryUrlCache.delete(key);
    return;
  }
  if ((deliveryUrlCache.get(key)?.expiresAt ?? 0) < expiresAt) deliveryUrlCache.set(key, { url: toBrowserAssetUrl(rawUrl), expiresAt });
}

/** 本地 File 上传到项目资产（multipart → RustFS），返回可访问 deliveryUrl。 */
export async function persistCanvasMediaFile(
  projectId: string,
  file: File,
  kind: "image" | "video" | "audio",
  onProgress?: (fraction: number) => void,
): Promise<PersistedMedia> {
  const assetType = kind === "image" ? "reference_image" : kind === "video" ? "video" : "audio";
  const created = await createProjectAsset(projectId, {
    type: assetType,
    name: (file.name || `${kind}-upload`).slice(0, 120),
    tags: ["canvas-upload", kind],
    metadata: { source: "canvas_upload", mimeType: file.type || undefined },
  });
  const uploaded = await uploadProjectAssetFile(projectId, created.assetId, file, file.name || `${kind}.bin`, "original", onProgress);
  // 后端签发的是站内相对路径（/api/v1/...）；浏览器必须经 Next 的 /api/backend 代理访问，
  // 直连 3000 会 404。与 resolveAssetDeliveryUrl 用同一转换：调用方把这个 URL 直接写进
  // content.url / preview.assets 渲染，未转换时 img 坏图、loadImage 失败，本地变换全部走 catch。
  const url = toBrowserAssetUrl((uploaded.deliveryUrl || created.deliveryUrl || "").trim());
  if (!url) throw new Error("存储未返回可访问地址");
  rememberDeliveryUrl(projectId, created.assetId, url);
  return { url, assetId: created.assetId };
}

/** base64 → /api/v1/storage/upload-base64（导演台渲染帧/视频上传通道） */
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

/**
 * deliveryUrl 由后端签发为站内相对路径（/api/v1/...）；浏览器必须经 Next 的
 * /api/backend 代理访问，直连 3000 端口会 404。绝对地址（OSS 直链）原样返回。
 * storage:// 是服务端内部存储 scheme、浏览器不可达（library_asset.preview_uri 即此形态，
 * 见 ux-gap D1）；返回 "" 让调用方走占位/按 assetId 重签，而不是渲染黑块。
 */
export function toBrowserAssetUrl(url: string): string {
  if (url.startsWith("storage://")) return "";
  if (url.startsWith("/api/backend")) return url;
  return url.startsWith("/api/") ? `/api/backend${url}` : url;
}

async function resolveAssetDeliveryUrl(projectId: string, assetId: string, forceRefresh: boolean): Promise<string> {
  const key = deliveryCacheKey(projectId, assetId);
  const cached = deliveryUrlCache.get(key);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + DELIVERY_REFRESH_MARGIN_MS) return cached.url;
  const pending = deliveryUrlRequests.get(key);
  if (pending) return pending;

  const request = (async () => {
    try {
      const asset = await api<{ deliveryUrl?: string | null; previewUri?: string | null; storageUri?: string | null; files?: Array<{ deliveryUrl?: string | null }> }>(
        `/api/v1/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}`,
      );
      const fromFiles = asset.files?.map((file) => file.deliveryUrl).find((url): url is string => Boolean(url && url.trim()));
      const rawUrl = (asset.deliveryUrl || fromFiles || asset.previewUri || asset.storageUri || "").trim();
      if (!rawUrl) { deliveryUrlCache.delete(key); return ""; }
      rememberDeliveryUrl(projectId, assetId, rawUrl);
      return toBrowserAssetUrl(rawUrl);
    } catch {
      deliveryUrlCache.delete(key);
      return "";
    }
  })().finally(() => deliveryUrlRequests.delete(key));
  deliveryUrlRequests.set(key, request);
  return request;
}

/** 按 assetId 拉 deliveryUrl（生成回写 hydrate）。 */
export async function resolveAssetDeliveryUrls(projectId: string, assetIds: string[], options: AssetDeliveryResolveOptions = {}): Promise<string[]> {
  const urls: string[] = [];
  const resolved = new Map<string, string>();
  for (const assetId of assetIds) {
    if (!assetId) { urls.push(""); continue; }
    let url = resolved.get(assetId);
    if (url === undefined) {
      url = await resolveAssetDeliveryUrl(projectId, assetId, options.forceRefresh === true);
      resolved.set(assetId, url);
    }
    urls.push(url);
  }
  return urls;
}

function mediaUrlOf(node: WorkflowNode): string {
  const c = node.content;
  if (c?.kind === "image") return (c.url || getImageContentAssets(c.urls)[c.selectedIndex ?? 0]?.url || "").trim();
  if (c?.kind === "video") return (c.videoUrl || "").trim();
  if (c?.kind === "audio") return (c.audioUrl || "").trim();
  if (c?.kind === "character") return (c.profile.previewUrl ?? "").trim();
  return "";
}

function allMediaUrlsOf(node: WorkflowNode): string[] {
  const c = node.content;
  if (c?.kind === "image") return [c.url, ...getImageContentAssets(c.urls).map((asset) => asset.url), ...(node.preview.assets ?? [])].filter((url): url is string => Boolean(url));
  if (c?.kind === "video") return [c.videoUrl, c.thumbnailUrl, ...(node.preview.assets ?? [])].filter((url): url is string => Boolean(url));
  if (c?.kind === "audio") return [c.audioUrl, ...(node.preview.assets ?? [])].filter((url): url is string => Boolean(url));
  if (c?.kind === "character") return [c.profile.previewUrl, ...(node.preview.assets ?? [])].filter((url): url is string => Boolean(url));
  return node.preview.assets ?? [];
}

function mediaUrlsOf(node: WorkflowNode): string[] {
  const c = node.content;
  if (c?.kind === "image") {
    const urls = getImageContentAssets(c.urls).map((asset) => asset.url);
    const selectedIndex = c.selectedIndex ?? 0;
    if (c.url && !urls[selectedIndex]) urls[selectedIndex] = c.url;
    return urls.length ? urls : [c.url || node.preview.assets?.[0] || ""].filter(Boolean);
  }
  if (c?.kind === "video") return [c.videoUrl || c.thumbnailUrl || node.preview.assets?.[0] || ""].filter(Boolean);
  if (c?.kind === "audio") return [c.audioUrl || node.preview.assets?.[0] || ""].filter(Boolean);
  if (c?.kind === "character") return [c.profile.previewUrl || node.preview.assets?.[0] || ""].filter(Boolean);
  return node.preview.assets ?? [];
}

function assetIdsOf(node: WorkflowNode): string[] {
  const c = node.content;
  const existing = c?.kind === "character"
    ? [c.profile.previewAssetId ?? ""]
    : c?.kind === "image" || c?.kind === "video" || c?.kind === "audio"
      ? c.assetIds ?? []
      : [];
  const configuredId = typeof node.config.assetId === "string" ? node.config.assetId : "";
  const urls = mediaUrlsOf(node);
  const count = Math.max(existing.length, urls.length, configuredId ? 1 : 0);
  return Array.from({ length: count }, (_, index) => existing[index] || (index === 0 ? configuredId : "") || assetIdFromDeliveryUrl(urls[index] ?? ""));
}

function primeDeliveryUrlCache(workflow: WorkflowDocument): void {
  if (!workflow.projectId) return;
  for (const node of workflow.nodes) {
    const assetIds = assetIdsOf(node);
    mediaUrlsOf(node).forEach((url, index) => {
      const assetId = assetIds[index] || assetIds[0];
      if (assetId && deliveryExpiresAt(url) !== null) rememberDeliveryUrl(workflow.projectId, assetId, url);
    });
  }
}

function shouldStripMediaUrl(url: string, assetId?: string): boolean {
  return url.startsWith("blob:") || Boolean(assetId && (url.startsWith("storage://") || deliveryExpiresAt(url) !== null));
}

function clearEphemeralMedia(node: WorkflowNode): WorkflowNode {
  const c = node.content;
  if (!c) return { ...node, preview: { ...node.preview, assets: [] } };
  if (c.kind === "image") {
    return {
      ...node,
      content: { ...c, url: undefined, urls: undefined, base64: undefined },
      preview: { ...node.preview, assets: [] },
      status: node.status === "success" ? "default" : node.status,
    };
  }
  if (c.kind === "video") {
    return {
      ...node,
      content: { ...c, videoUrl: undefined, thumbnailUrl: undefined },
      preview: { ...node.preview, assets: [] },
      status: node.status === "success" ? "default" : node.status,
    };
  }
  if (c.kind === "audio") {
    return {
      ...node,
      content: { ...c, audioUrl: undefined, base64: undefined },
      preview: { ...node.preview, assets: [] },
      status: node.status === "success" ? "default" : node.status,
    };
  }
  if (c.kind === "character") {
    return { ...node, content: { ...c, profile: { ...c.profile, previewUrl: undefined } }, preview: { ...node.preview, assets: [] } };
  }
  return node;
}

function applyMediaUrl(node: WorkflowNode, urls: string[], assetIds: string[]): WorkflowNode {
  const c = node.content;
  if (!c) return node;
  if (c.kind === "image") {
    // 多图重签：与 assetIds 等长对位，delivery 失败的槽位保留为 error。
    const currentAssets = getImageContentAssets(c.urls);
    const slotCount = Math.max(currentAssets.length, urls.length, assetIds.length);
    const assets = Array.from({ length: slotCount }, (_, index) => {
      const existing = currentAssets[index];
      const url = urls[index] ?? "";
      return url
        ? { ...(existing ?? { url: "" }), url, status: "success" as const, errorDetails: undefined }
        : { ...(existing ?? { url: "" }), url: "", status: "error" as const, errorDetails: existing?.errorDetails || "生成失败" };
    });
    const primary = assets.find((asset) => asset.url)?.url ?? "";
    const aggregateStatus = getImageContentStatus(assets);
    return {
      ...node,
      status: aggregateStatus === "error" ? "error" : aggregateStatus === "loading" ? "generating" : "success",
      errorDetails: aggregateStatus === "error" ? assets.find((asset) => asset.status === "error")?.errorDetails || "生成失败" : undefined,
      content: { ...c, url: primary || undefined, urls: assets.length ? assets : undefined, assetIds },
      preview: { ...node.preview, kind: node.preview.kind === "stack" ? "stack" : "image", assets: primary ? [primary] : [] },
    };
  }
  const first = urls.find(Boolean) ?? "";
  if (c.kind === "video") {
    if (!first) return { ...node, status: "error", errorDetails: "生成失败", content: { ...c, videoUrl: undefined, assetIds }, preview: { ...node.preview, kind: "video", assets: [] } };
    return {
      ...node,
      status: "success",
      content: { ...c, videoUrl: first, assetIds },
      preview: { ...node.preview, kind: "video", assets: [first] },
    };
  }
  if (c.kind === "audio") {
    if (!first) return { ...node, status: "error", errorDetails: "生成失败", content: { ...c, audioUrl: undefined, assetIds }, preview: { ...node.preview, assets: [] } };
    return {
      ...node,
      status: "success",
      content: { ...c, audioUrl: first, assetIds },
      preview: { ...node.preview, assets: [first] },
    };
  }
  // 角色卡设定图重签：previewUrl 过期换新，不置 error（角色资料字段与媒体成败无关）。
  if (c.kind === "character") {
    if (!first) {
      return { ...node, content: { ...c, profile: { ...c.profile, previewUrl: undefined } }, preview: { ...node.preview, assets: [] } };
    }
    return {
      ...node,
      content: { ...c, profile: { ...c.profile, previewUrl: first } },
      preview: { ...node.preview, kind: "image", assets: [first] },
    };
  }
  return node;
}

function sanitizedImageUrls(urls: WorkflowImageAssetValue[] | undefined, assetIds: string[]) {
  if (!urls) return urls;
  let changed = false;
  const sanitized = urls.map((asset, index) => {
    const url = typeof asset === "string" ? asset : asset.url;
    if (!shouldStripMediaUrl(url, assetIds[index] || assetIdFromDeliveryUrl(url))) return asset;
    changed = true;
    return typeof asset === "string" ? "" : { ...asset, url: "" };
  });
  return changed ? sanitized : urls;
}

function sanitizedPreviewAssets(node: WorkflowNode, assetIds: string[]): string[] | undefined {
  const assets = node.preview.assets;
  if (!assets?.length) return assets;
  const sanitized = assets.filter((url, index) => !shouldStripMediaUrl(url, assetIds[index] || assetIds[0] || assetIdFromDeliveryUrl(url)));
  return sanitized.length === assets.length ? assets : sanitized;
}

function sanitizedVideoReferences(references: VideoReference[] | undefined) {
  if (!references) return references;
  let changed = false;
  const sanitized = references.map((reference) => {
    const url = reference.resolvedUrl;
    if (!url) return reference;
    const assetId = reference.assetId || assetIdFromDeliveryUrl(url);
    if (!shouldStripMediaUrl(url, assetId || reference.nodeId)) return reference;
    changed = true;
    return { ...reference, ...(assetId ? { assetId } : {}), resolvedUrl: undefined };
  });
  return changed ? sanitized : references;
}

export function sanitizeWorkflowMediaForPersist(workflow: WorkflowDocument): WorkflowDocument {
  let changed = false;
  const nodes = workflow.nodes.map((node) => {
    if (node.kind !== "image" && node.kind !== "video" && node.kind !== "audio" && node.kind !== "character") return node;
    const assetIds = assetIdsOf(node);
    const hasAssetIds = assetIds.some(Boolean);
    const previewAssets = sanitizedPreviewAssets(node, assetIds);
    const preview = previewAssets === node.preview.assets ? node.preview : { ...node.preview, assets: previewAssets };
    const current = node.content;
    let content = current;
    let status = node.status;

    if (node.kind === "image") {
      if (current?.kind === "image") {
        const selectedIndex = current.selectedIndex ?? 0;
        const urlId = assetIds[selectedIndex] || assetIds[0] || assetIdFromDeliveryUrl(current.url ?? "");
        const url = current.url && shouldStripMediaUrl(current.url, urlId) ? undefined : current.url;
        const urls = sanitizedImageUrls(current.urls, assetIds);
        const hasBlob = current.url?.startsWith("blob:") || getImageContentAssets(current.urls).some((asset) => asset.url.startsWith("blob:"));
        const base64 = hasBlob && !hasAssetIds ? undefined : current.base64;
        const idsChanged = hasAssetIds && (current.assetIds?.length !== assetIds.length || assetIds.some((id, index) => current.assetIds?.[index] !== id));
        if (url !== current.url || urls !== current.urls || base64 !== current.base64 || idsChanged) {
          content = { ...current, url, urls, base64, ...(idsChanged ? { assetIds } : {}) };
          if (hasBlob && !hasAssetIds && status === "success") status = "default";
        }
      } else if (!current && hasAssetIds) {
        content = { kind: "image", assetIds };
      }
    } else if (node.kind === "video") {
      if (current?.kind === "video") {
        const url = current.videoUrl && shouldStripMediaUrl(current.videoUrl, assetIds[0] || assetIdFromDeliveryUrl(current.videoUrl)) ? undefined : current.videoUrl;
        const thumbnailUrl = current.thumbnailUrl && shouldStripMediaUrl(current.thumbnailUrl, assetIds[0] || assetIdFromDeliveryUrl(current.thumbnailUrl)) ? undefined : current.thumbnailUrl;
        const references = sanitizedVideoReferences(current.references);
        const hasBlob = current.videoUrl?.startsWith("blob:");
        const idsChanged = hasAssetIds && (current.assetIds?.length !== assetIds.length || assetIds.some((id, index) => current.assetIds?.[index] !== id));
        if (url !== current.videoUrl || thumbnailUrl !== current.thumbnailUrl || references !== current.references || idsChanged) {
          content = { ...current, videoUrl: url, thumbnailUrl, references, ...(idsChanged ? { assetIds } : {}) };
          if (hasBlob && !hasAssetIds && status === "success") status = "default";
        }
      } else if (!current && hasAssetIds) {
        content = { kind: "video", assetIds };
      }
    } else if (node.kind === "audio") {
      if (current?.kind === "audio") {
        const url = current.audioUrl && shouldStripMediaUrl(current.audioUrl, assetIds[0] || assetIdFromDeliveryUrl(current.audioUrl)) ? undefined : current.audioUrl;
        const hasBlob = current.audioUrl?.startsWith("blob:");
        const base64 = hasBlob && !hasAssetIds ? undefined : current.base64;
        const idsChanged = hasAssetIds && (current.assetIds?.length !== assetIds.length || assetIds.some((id, index) => current.assetIds?.[index] !== id));
        if (url !== current.audioUrl || base64 !== current.base64 || idsChanged) {
          content = { ...current, audioUrl: url, base64, ...(idsChanged ? { assetIds } : {}) };
          if (hasBlob && !hasAssetIds && status === "success") status = "default";
        }
      } else if (!current && hasAssetIds) {
        content = { kind: "audio", assetIds };
      }
    } else if (current?.kind === "character") {
      const previewAssetId = current.profile.previewAssetId || assetIds[0] || undefined;
      const previewUrl = current.profile.previewUrl && shouldStripMediaUrl(current.profile.previewUrl, previewAssetId || assetIdFromDeliveryUrl(current.profile.previewUrl)) ? undefined : current.profile.previewUrl;
      if (previewAssetId !== current.profile.previewAssetId || previewUrl !== current.profile.previewUrl) {
        content = { ...current, profile: { ...current.profile, previewAssetId, previewUrl } };
      }
    }

    if (content === current && preview === node.preview && status === node.status) return node;
    changed = true;
    return { ...node, content, preview, status };
  });
  return changed ? { ...workflow, nodes } : workflow;
}

export function prepareWorkflowMediaForDisplay(workflow: WorkflowDocument): WorkflowDocument {
  let changed = false;
  const nodes = workflow.nodes.map((node) => {
    if (!allMediaUrlsOf(node).some((url) => url.startsWith("blob:"))) return node;
    changed = true;
    return clearEphemeralMedia(node);
  });
  return changed ? { ...workflow, nodes } : workflow;
}

/**
 * 工作区加载后：有 assetIds 的媒体一律重签 deliveryUrl；
 * 仅 blob、无 assetId 的清空，避免「预览失效」死壳。
 */
export async function rehydrateWorkflowMedia(workflow: WorkflowDocument): Promise<WorkflowDocument> {
  const projectId = workflow.projectId;
  primeDeliveryUrlCache(workflow);
  const sanitized = sanitizeWorkflowMediaForPersist(workflow);
  if (!projectId) return sanitized;
  const next = sanitized;

  const jobs = next.nodes
    .filter((node) => node.kind === "image" || node.kind === "video" || node.kind === "audio" || node.kind === "character")
    .map((node) => ({ node, assetIds: assetIdsOf(node) }))
    .filter((row) => row.assetIds.some(Boolean));

  if (!jobs.length) return next;

  const resolved = await Promise.all(
    jobs.map(async ({ node, assetIds }) => {
      const urls = await resolveAssetDeliveryUrls(projectId, assetIds);
      return { nodeId: node.id, urls, assetIds };
    }),
  );

  const byId = new Map(resolved.map((row) => [row.nodeId, row]));
  let changed = false;
  const nodes = next.nodes.map((node) => {
    const hit = byId.get(node.id);
    if (!hit) return node;
    const freshUrl = hit.urls.find(Boolean) ?? "";
    const content = node.content;
    const currentImageAssets = content?.kind === "image" ? getImageContentAssets(content.urls) : [];
    const imageSlotsMatch = content?.kind !== "image"
      || (currentImageAssets.length === hit.urls.length && currentImageAssets.every((asset, index) => asset.url === (hit.urls[index] ?? "")));
    const imageIdsMatch = content?.kind !== "image"
      || ((content.assetIds ?? []).length === hit.assetIds.length && (content.assetIds ?? []).every((id, index) => id === hit.assetIds[index]));
    if (freshUrl && mediaUrlOf(node) === freshUrl && imageSlotsMatch && imageIdsMatch) return node;
    changed = true;
    return applyMediaUrl(node, hit.urls, hit.assetIds);
  });
  return changed ? { ...next, nodes, updatedAt: new Date().toISOString() } : next;
}
