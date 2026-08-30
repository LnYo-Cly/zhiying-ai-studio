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
