import { api } from "@/lib/auth/auth-client";

export type CreativeCatalogKind = "effect" | "camera_move" | "style_preset" | "workbench_tool";

export type CreativeCatalogItem = {
  id: string;
  kind: CreativeCatalogKind;
  name: string;
  previewUri?: string | null;
  promptPayload?: Record<string, unknown>;
  authorId: string;
  authorName: string;
  commercial: boolean;
  tags: string[];
  sortRank: number;
  usageCount: number;
  status: string;
  modelConstraints?: string[];
  favorited: boolean;
};

export type CreativeCatalogPage = {
  items: CreativeCatalogItem[];
  page: number;
  pageSize: number;
  total: number;
};

export async function listCreativeCatalog(params: {
  kind: CreativeCatalogKind;
  q?: string;
  tag?: string;
  mine?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<CreativeCatalogPage> {
  const query = new URLSearchParams();
  query.set("kind", params.kind);
  if (params.q) query.set("q", params.q);
  if (params.tag) query.set("tag", params.tag);
  if (params.mine) query.set("mine", "true");
  query.set("page", String(params.page ?? 1));
  query.set("pageSize", String(params.pageSize ?? 24));
  return api<CreativeCatalogPage>(`/api/v1/catalog/items?${query.toString()}`);
}

export async function listRecentCreativeCatalog(kind: CreativeCatalogKind, limit = 12): Promise<CreativeCatalogItem[]> {
  const query = new URLSearchParams({ kind, limit: String(limit) });
  return api<CreativeCatalogItem[]>(`/api/v1/catalog/recent?${query.toString()}`);
}

export async function favoriteCreativeCatalogItem(id: string): Promise<void> {
  await api<void>(`/api/v1/catalog/items/${encodeURIComponent(id)}/favorites`, { method: "POST", body: {} });
}

export async function unfavoriteCreativeCatalogItem(id: string): Promise<void> {
  await api<void>(`/api/v1/catalog/items/${encodeURIComponent(id)}/favorites`, { method: "DELETE" });
}

export type CreativeStyleDraft = {
  name: string;
  description?: string;
  previewUri?: string;
  tags: string[];
  prompt: string;
  negativePrompt?: string;
};

export async function listMineCreativeCatalog(kind: CreativeCatalogKind): Promise<CreativeCatalogItem[]> {
  const query = new URLSearchParams({ kind, page: "1", pageSize: "48" });
  const page = await api<CreativeCatalogPage>(`/api/v1/catalog/items/mine?${query.toString()}`);
  return page.items;
}

export async function createCreativeCatalogStyle(draft: CreativeStyleDraft): Promise<CreativeCatalogItem> {
  return api<CreativeCatalogItem>("/api/v1/catalog/items", {
    method: "POST",
    body: {
      kind: "style_preset",
      name: draft.name,
      previewUri: draft.previewUri || undefined,
      promptPayload: {
        prompt: draft.prompt,
        negativePrompt: draft.negativePrompt || undefined,
        description: draft.description || undefined,
      },
      tags: draft.tags,
    },
  });
}

export async function deleteCreativeCatalogItem(id: string): Promise<void> {
  await api<void>(`/api/v1/catalog/items/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export type CreativeCatalogSaveBody = {
  id?: string;
  kind: CreativeCatalogKind;
  name: string;
  previewUri?: string;
  promptPayload?: Record<string, unknown>;
  authorName?: string;
  commercial?: boolean;
  tags?: string[];
  sortRank?: number;
  status?: string;
  modelConstraints?: string[];
};

/** 管理端上架/编辑目录项；workbench_tool 的 promptPayload 由服务端校验形状。 */
export async function saveAdminCreativeCatalogItem(body: CreativeCatalogSaveBody): Promise<CreativeCatalogItem> {
  return api<CreativeCatalogItem>("/api/v1/admin/catalog/items", { method: "POST", body });
}

export async function reportCreativeCatalogUsage(id: string, submissionId: string, nodeId?: string): Promise<void> {
  await api<void>(`/api/v1/catalog/items/${encodeURIComponent(id)}/usage`, {
    method: "POST",
    body: { submissionId, nodeId },
  });
}

export function kindLabel(kind: CreativeCatalogKind) {
  if (kind === "effect") return "特效";
  if (kind === "camera_move") return "运镜";
  if (kind === "workbench_tool") return "工具";
  return "风格";
}
