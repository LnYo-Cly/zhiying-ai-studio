import type { ModelCatalogItem } from "./types";

export type ModelCatalogScope = "official" | "user";

/**
 * The server is the authority for model ownership. Missing metadata is kept
 * in the official bucket rather than guessed from a provider name.
 */
export function modelCatalogScope(model: ModelCatalogItem): ModelCatalogScope {
  return model.metadata?.catalogScope === "user" ? "user" : "official";
}

export function groupModelCatalog(models: ModelCatalogItem[]) {
  return {
    official: models.filter((model) => modelCatalogScope(model) === "official"),
    user: models.filter((model) => modelCatalogScope(model) === "user"),
  };
}

/**
 * BYOK 常驻条目的凭据就绪态：只有后端显式下发 credentialReady=false 才禁用选择
 * （凭据缺失/停用 → 引导设置页）；官方条目与就绪 BYOK 条目都可选。
 */
export function modelCredentialReady(model: ModelCatalogItem): boolean {
  return model.credentialReady !== false;
}

/**
 * 渠道信息行文案：channelCount/providerDisplayName 是后端按路由与实例下发的真实值，
 * 缺一不显；两者都没有时返回 null（不渲染该行）。
 */
export function modelChannelLabel(model: ModelCatalogItem): string | null {
  const parts: string[] = [];
  if (typeof model.channelCount === "number" && model.channelCount > 0) {
    parts.push(`${model.channelCount} 个渠道`);
  }
  if (model.providerDisplayName) parts.push(model.providerDisplayName);
  return parts.length ? parts.join(" · ") : null;
}
