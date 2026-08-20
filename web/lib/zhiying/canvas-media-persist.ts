// 画布本地媒体 → RustFS（S3）持久化 + assetIds hydrate。
import { api } from "@/lib/auth/auth-client";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";
import type { WorkflowDocument, WorkflowNode } from "@/lib/zhiying/workflow-model";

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
 */
function toBrowserAssetUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return url.startsWith("/api/backend") ? url : `/api/backend${url}`;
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
      if (url) urls.push(toBrowserAssetUrl(url));
    } catch {
      // skip broken asset
    }
  }
  return urls;
}

function mediaUrlOf(node: WorkflowNode): string {
  const c = node.content;
  if (!c) return "";
  if (c.kind === "image") return (c.url || c.urls?.[0] || "").trim();
  if (c.kind === "video") return (c.videoUrl || "").trim();
  if (c.kind === "audio") return (c.audioUrl || "").trim();
  return "";
}

function assetIdsOf(node: WorkflowNode): string[] {
  const c = node.content;
  if (!c || (c.kind !== "image" && c.kind !== "video" && c.kind !== "audio")) return [];
  return (c.assetIds ?? []).filter(Boolean);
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

function applyMediaUrl(node: WorkflowNode, url: string, assetIds: string[]): WorkflowNode {
  const c = node.content;
  if (!c) return node;
  if (c.kind === "image") {
    return {
      ...node,
      status: "success",
      content: { ...c, url, urls: [url], assetIds },
      preview: { ...node.preview, kind: node.preview.kind === "stack" ? "stack" : "image", assets: [url] },
    };
  }
  if (c.kind === "video") {
    return {
      ...node,
      status: "success",
      content: { ...c, videoUrl: url, assetIds },
      preview: { ...node.preview, kind: "video", assets: [url] },
    };
  }
  if (c.kind === "audio") {
    return {
      ...node,
      status: "success",
      content: { ...c, audioUrl: url, assetIds },
      preview: { ...node.preview, assets: [url] },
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
    .filter((node) => node.kind === "image" || node.kind === "video" || node.kind === "audio")
    .map((node) => ({ node, assetIds: assetIdsOf(node) }))
    .filter((row) => row.assetIds.length > 0);

  if (!jobs.length) return next;

  const resolved = await Promise.all(
    jobs.map(async ({ node, assetIds }) => {
      const urls = await resolveAssetDeliveryUrls(projectId, assetIds);
      return { nodeId: node.id, url: urls[0] || "", assetIds };
    }),
  );

  const byId = new Map(resolved.map((row) => [row.nodeId, row]));
  let changed = false;
  const nodes = next.nodes.map((node) => {
    const hit = byId.get(node.id);
    if (!hit?.url) return node;
    if (mediaUrlOf(node) === hit.url) return node;
    changed = true;
    return applyMediaUrl(node, hit.url, hit.assetIds);
  });
  return changed ? { ...next, nodes, updatedAt: new Date().toISOString() } : next;
}
