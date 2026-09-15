// 画布节点产出 → 下载 / 保存到资产（composer-pills-references-v1 §5）。

import { getImageContentUrls, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";

export type NodeMediaItem = {
  nodeId: string;
  title: string;
  assetType: "reference_image" | "video" | "audio";
  url: string;
  fileName: string;
};

/** 从节点 content / preview 收集可导出媒体 URL。 */
export function collectNodeMedia(node: WorkflowNode): NodeMediaItem[] {
  const items: NodeMediaItem[] = [];
  const content = node.content;
  if (content?.kind === "image") {
    const urls = Array.from(new Set([...getImageContentUrls(content.urls), content.url].filter((u): u is string => Boolean(u))));
    urls.forEach((url, index) => {
      items.push({
        nodeId: node.id,
        title: node.title,
        assetType: "reference_image",
        url,
        fileName: sanitizeName(node.title) + (urls.length > 1 ? `_${index + 1}` : "") + extFromUrl(url, ".png"),
      });
    });
  } else if (content?.kind === "video" && content.videoUrl) {
    items.push({
      nodeId: node.id,
      title: node.title,
      assetType: "video",
      url: content.videoUrl,
      fileName: sanitizeName(node.title) + extFromUrl(content.videoUrl, ".mp4"),
    });
  } else if (content?.kind === "audio" && (content.audioUrl || content.base64)) {
    const url = content.audioUrl || dataUrlFromBase64(content.base64, content.format || "audio/mpeg");
    if (url) {
      items.push({
        nodeId: node.id,
        title: node.title,
        assetType: "audio",
        url,
        fileName: sanitizeName(node.title) + extFromUrl(url, ".mp3"),
      });
    }
  }
  for (const asset of node.preview?.assets ?? []) {
    if (!asset || items.some((item) => item.url === asset)) continue;
    const kind = node.kind === "video" ? "video" : node.kind === "audio" ? "audio" : "reference_image";
    items.push({
      nodeId: node.id,
      title: node.title,
      assetType: kind,
      url: asset,
      fileName: sanitizeName(node.title) + extFromUrl(asset, kind === "video" ? ".mp4" : kind === "audio" ? ".mp3" : ".png"),
    });
  }
  return items;
}

export function collectSelectionMedia(nodes: WorkflowNode[]): NodeMediaItem[] {
  return nodes.flatMap(collectNodeMedia);
}

/** 触发浏览器下载；跨域 URL 走 fetch→blob（失败则 window.open）。 */
export async function downloadMediaItems(items: NodeMediaItem[]): Promise<{ ok: number; skipped: number }> {
  let ok = 0;
  let skipped = 0;
  for (const item of items) {
    try {
      await triggerDownload(item.url, item.fileName);
      ok += 1;
    } catch {
      skipped += 1;
    }
  }
  return { ok, skipped };
}

/** 为每个媒体 create asset + upload；返回成功/跳过计数。 */
export async function saveMediaItemsToLibrary(
  projectId: string,
  items: NodeMediaItem[],
): Promise<{ ok: number; skipped: number; errors: string[] }> {
  let ok = 0;
  let skipped = 0;
  const errors: string[] = [];
  for (const item of items) {
    try {
      const blob = await fetchBlob(item.url);
      const created = await createProjectAsset(projectId, {
        type: item.assetType,
        name: item.title.slice(0, 120) || item.fileName,
        tags: ["canvas-export", item.nodeId],
        metadata: { sourceNodeId: item.nodeId, source: "canvas_export" },
      });
      await uploadProjectAssetFile(projectId, created.assetId, blob, item.fileName);
      ok += 1;
    } catch (error) {
      skipped += 1;
      errors.push(item.title + ": " + (error instanceof Error ? error.message : "失败"));
    }
  }
  return { ok, skipped, errors };
}

function sanitizeName(name: string) {
  return (name || "export").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 48);
}

function extFromUrl(url: string, fallback: string) {
  try {
    const path = new URL(url, "https://local.invalid").pathname;
    const match = path.match(/(\.[a-zA-Z0-9]{2,5})$/);
    return match ? match[1].toLowerCase() : fallback;
  } catch {
    return fallback;
  }
}

function dataUrlFromBase64(base64?: string, mime = "audio/mpeg") {
  if (!base64) return "";
  if (base64.startsWith("data:")) return base64;
  return `data:${mime};base64,${base64}`;
}

async function fetchBlob(url: string): Promise<Blob> {
  if (url.startsWith("data:")) {
    const res = await fetch(url);
    return res.blob();
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error("fetch " + res.status);
  return res.blob();
}

async function triggerDownload(url: string, fileName: string) {
  if (url.startsWith("blob:") || url.startsWith("data:")) {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  try {
    const blob = await fetchBlob(url);
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objectUrl);
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
