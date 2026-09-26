// 画布本地媒体 → RustFS（S3）持久化 + assetIds hydrate。
import { api } from "@/lib/auth/auth-client";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";
import {
  getImageContentAssets,
  getImageContentStatus,
  getImageContentUrls,
  type WorkflowDocument,
  type WorkflowNode,
} from "@/lib/zhiying/workflow-model";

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

/** 按 assetId 拉 deliveryUrl（生成回写 hydrate）。 */
export async function resolveAssetDeliveryUrls(projectId: string, assetIds: string[]): Promise<string[]> {
  const urls: string[] = [];
  for (const assetId of assetIds) {
    if (!assetId) { urls.push(""); continue; }
    try {
      const asset = await api<{ deliveryUrl?: string | null; previewUri?: string | null; storageUri?: string | null; files?: Array<{ deliveryUrl?: string | null }> }>(
        `/api/v1/projects/${encodeURIComponent(projectId)}/assets/${encodeURIComponent(assetId)}`,
      );
      const fromFiles = asset.files?.map((f) => f.deliveryUrl).find((u): u is string => Boolean(u && u.trim()));
      const url = (asset.deliveryUrl || fromFiles || asset.previewUri || asset.storageUri || "").trim();
      urls.push(url ? toBrowserAssetUrl(url) : "");
    } catch {
      urls.push(""); // 占位保持与 assetIds 对位（多图 selectedIndex 不错卡）
    }
  }
  return urls;
}

function mediaUrlOf(node: WorkflowNode): string {
  const c = node.content;
  if (!c) return "";
  if (c.kind === "image") return (c.url || getImageContentUrls(c.urls)[0] || "").trim();
  if (c.kind === "video") return (c.videoUrl || "").trim();
  if (c.kind === "audio") return (c.audioUrl || "").trim();
  // 角色卡设定图：profile.previewUrl 由 previewAssetId 重签刷新
  if (c.kind === "character") return (c.profile.previewUrl ?? "").trim();
  return "";
}

function assetIdsOf(node: WorkflowNode): string[] {
  const c = node.content;
  if (!c) return [];
  if (c.kind === "character") return c.profile.previewAssetId ? [c.profile.previewAssetId] : [];
  if (c.kind !== "image" && c.kind !== "video" && c.kind !== "audio") return [];
  return c.assetIds ?? [];
}

function clearEphemeralMedia(node: WorkflowNode): WorkflowNode {
  const c = node.content;
  if (!c) return node;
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

/** 落盘前去掉 blob:（刷新后必挂），保留 assetIds 供 rehydrate。 */
export function sanitizeWorkflowMediaForPersist(workflow: WorkflowDocument): WorkflowDocument {
  let changed = false;
  const nodes = workflow.nodes.map((node) => {
    if (node.kind !== "image" && node.kind !== "video" && node.kind !== "audio") return node;
    const url = mediaUrlOf(node);
    if (!url.startsWith("blob:")) return node;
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
