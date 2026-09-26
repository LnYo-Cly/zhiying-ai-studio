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
