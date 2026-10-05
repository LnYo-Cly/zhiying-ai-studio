import { describe, expect, test } from "vitest";
import type { ModelCatalogItem } from "./types";
import { groupModelCatalog, modelCatalogScope, modelChannelLabel, modelCredentialReady } from "./model-catalog";

function model(id: string, metadata?: Record<string, unknown>): ModelCatalogItem {
  return {
    id,
    modality: "chat",
    providerId: "user-looking-provider",
    protocol: "provider_native",
    displayName: id,
    supportsVision: false,
    supportsTools: true,
    enabled: true,
    metadata,
  };
}

describe("model catalog ownership", () => {
  test("only explicit user metadata enters the user catalog", () => {
    const official = model("official-without-scope");
    const explicitUser = model("user-model", { catalogScope: "user" });
    const unknownScope = model("unknown-scope", { catalogScope: "workspace" });

    expect(modelCatalogScope(official)).toBe("official");
    expect(modelCatalogScope(explicitUser)).toBe("user");
    expect(modelCatalogScope(unknownScope)).toBe("official");
    expect(groupModelCatalog([official, explicitUser, unknownScope])).toEqual({
      official: [official, unknownScope],
      user: [explicitUser],
    });
  });

  test("credentialReady=false marks a resident BYOK entry as not selectable", () => {
    const notReady = { ...model("byok-disabled", { catalogScope: "user" }), credentialReady: false };
    const ready = { ...model("byok-ready", { catalogScope: "user" }), credentialReady: true };
    const official = model("official-row");

    expect(modelCredentialReady(notReady)).toBe(false);
    expect(modelCredentialReady(ready)).toBe(true);
    // 官方域条目不携带该字段——不挡选择。
    expect(modelCredentialReady(official)).toBe(true);
  });
});

describe("model channel label", () => {
  test("renders only when backend supplies channel data", () => {
    expect(modelChannelLabel({ ...model("m"), channelCount: 3, providerDisplayName: "GLM 主渠道" }))
      .toBe("3 个渠道 · GLM 主渠道");
    expect(modelChannelLabel({ ...model("m"), channelCount: 1 })).toBe("1 个渠道");
    expect(modelChannelLabel({ ...model("m"), providerDisplayName: "Agnes" })).toBe("Agnes");
    // 0 渠道与字段缺失都不渲染该行。
    expect(modelChannelLabel({ ...model("m"), channelCount: 0 })).toBeNull();
    expect(modelChannelLabel(model("m"))).toBeNull();
  });
});
