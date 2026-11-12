import { api } from "@/lib/auth/auth-client";
import { toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";

/**
 * K4 节点级媒体版本历史：后端按 project_id + shot_node_id 回放 composer_submission 的成功结果
 * （见 ComposerNodeHistoryController）。urls 是资产签名投递地址，浏览器需经 /api/backend 代理。
 */
export type NodeMediaHistoryItem = {
  submissionId: string;
  createdAt: string;
  modality: "image" | "video" | "audio";
  model: string | null;
  promptSummary: string;
  assetIds: string[];
  urls: string[];
};

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function texts(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export async function fetchNodeMediaHistory(projectId: string, nodeId: string): Promise<NodeMediaHistoryItem[]> {
  const payload = await api<{ items?: unknown }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/nodes/${encodeURIComponent(nodeId)}/media-history`,
  );
  const rows = Array.isArray(payload?.items) ? payload.items : [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const submissionId = text(item.submissionId);
    if (!submissionId) return [];
    const modality = text(item.modality);
    return [{
      submissionId,
      createdAt: text(item.createdAt),
      modality: modality === "video" || modality === "audio" ? modality : "image",
      model: text(item.model) || null,
      promptSummary: text(item.promptSummary),
      assetIds: texts(item.assetIds),
      urls: texts(item.urls).map(toBrowserAssetUrl).filter(Boolean),
    }];
  });
}
