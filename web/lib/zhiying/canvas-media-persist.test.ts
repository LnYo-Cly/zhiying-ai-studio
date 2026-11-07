import { beforeEach, describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, serializeWorkflow } from "@/lib/zhiying/workflow-model";
import { deliveryRefFromUrl, isAssetDeliveryUrlExpiring, persistCanvasMediaFile, rehydrateWorkflowMedia, resolveAssetDeliveryUrls, sanitizeWorkflowMediaForPersist, toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";
import { patchNodeMedia } from "@/components/create/hooks/canvas-node-media-actions";

const { apiMock, createAssetMock, uploadAssetMock } = vi.hoisted(() => ({
  apiMock: vi.fn(), createAssetMock: vi.fn(), uploadAssetMock: vi.fn(),
}));
vi.mock("@/lib/auth/auth-client", () => ({
  api: apiMock,
  apiUploadWithProgress: vi.fn(),
  getStoredUser: () => null,
}));
vi.mock("@/lib/zhiying/library-asset-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/zhiying/library-asset-api")>()),
  createProjectAsset: createAssetMock,
  uploadProjectAssetFile: uploadAssetMock,
}));

beforeEach(() => {
  apiMock.mockReset();
  createAssetMock.mockReset();
  uploadAssetMock.mockReset();
  apiMock.mockImplementation(async (path: string) => {
    if (path.includes("/assets/ast_1")) return { deliveryUrl: "https://cdn.example/fresh.png" };
    if (path.includes("/assets/ast_2")) return { deliveryUrl: "https://cdn.example/fresh-two.png" };
    if (path.includes("/assets/ast_cache")) return { deliveryUrl: `https://cdn.example/cache.png?expires=${Math.floor(Date.now() / 1000) + 300}&signature=cache` };
    throw new Error("missing");
  });
});

describe("toBrowserAssetUrl", () => {
  test("proxies api-relative urls and passes absolute urls through", () => {
    expect(toBrowserAssetUrl("/api/v1/projects/p/assets/a/files/f/content?expires=1")).toBe("/api/backend/api/v1/projects/p/assets/a/files/f/content?expires=1");
    expect(toBrowserAssetUrl("/api/backend/api/v1/x")).toBe("/api/backend/api/v1/x");
    expect(toBrowserAssetUrl("https://cdn.example/f.png")).toBe("https://cdn.example/f.png");
    expect(toBrowserAssetUrl("blob:http://localhost/abc")).toBe("blob:http://localhost/abc");
  });

  test("returns empty for storage:// uris that browsers cannot load", () => {
    expect(toBrowserAssetUrl("storage://projects/p/assets/a/preview/f.png")).toBe("");
  });
});

describe("persistCanvasMediaFile", () => {
  const rawDelivery = "/api/v1/projects/prj_1/assets/ast_new/files/asf_1/content?expires=9999999999&signature=abc";

  test("returns a browser-reachable (proxied) url, not the raw backend path", async () => {
    createAssetMock.mockResolvedValue({ assetId: "ast_new", deliveryUrl: rawDelivery });
    uploadAssetMock.mockResolvedValue({ fileId: "asf_1", deliveryUrl: rawDelivery });

    const saved = await persistCanvasMediaFile("prj_1", new File(["x"], "a.png", { type: "image/png" }), "image");

    expect(saved.assetId).toBe("ast_new");
    expect(saved.url).toBe(`/api/backend${rawDelivery}`);
  });

  test("passes absolute storage urls through unchanged", async () => {
    const absolute = "https://cdn.example/a.png?expires=9999999999&signature=abc";
    createAssetMock.mockResolvedValue({ assetId: "ast_abs", deliveryUrl: absolute });
    uploadAssetMock.mockResolvedValue({ fileId: "asf_abs", deliveryUrl: absolute });

    const saved = await persistCanvasMediaFile("prj_1", new File(["x"], "a.png", { type: "image/png" }), "image");

    expect(saved.url).toBe(absolute);
  });
});

describe("sanitizeWorkflowMediaForPersist", () => {
  test("strips blob urls but keeps assetIds", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const dirty = {
      ...created.workflow,
      nodes: created.workflow.nodes.map((item) =>
        item.id === node.id
          ? patchNodeMedia(item, "image", "blob:http://localhost/abc", { assetIds: ["ast_1"], status: "success" })
          : item,
      ),
    };
    const next = sanitizeWorkflowMediaForPersist(dirty);
    const out = next.nodes.find((n) => n.id === node.id)!;
    expect(out.content?.kind).toBe("image");
    if (out.content?.kind === "image") {
      expect(out.content.url).toBeUndefined();
      expect(out.content.assetIds).toEqual(["ast_1"]);
    }
    expect(out.preview.assets).toEqual([]);
  });

  test("strips signed URLs and recovers stable asset IDs from legacy delivery paths", () => {
    const image = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const video = addWorkflowNode(image.workflow, "video", { x: 400, y: 0 });
    const imageNode = image.workflow.nodes.find((node) => node.id === image.nodeId)!;
    const videoNode = video.workflow.nodes.find((node) => node.id === video.nodeId)!;
    const signedImage = "/api/backend/api/v1/projects/prj_1/assets/ast_legacy_image/files/asf_1/content?expires=1&signature=test";
    const signedVideo = "/api/backend/api/v1/projects/prj_1/assets/ast_legacy_video/files/asf_2/content?expires=1&signature=test";
    const legacy = {
      ...video.workflow,
      projectId: "prj_1",
      nodes: video.workflow.nodes.map((node) => node.id === imageNode.id
        ? { ...node, content: { kind: "image" as const, url: signedImage, urls: [{ url: signedImage, status: "success" as const }] }, preview: { ...node.preview, assets: [signedImage] } }
        : node.id === videoNode.id
          ? { ...node, content: { kind: "video" as const, videoUrl: signedVideo, thumbnailUrl: signedVideo, references: [{ role: "reference" as const, assetId: "ast_ref", resolvedUrl: signedImage }] }, preview: { ...node.preview, assets: [signedVideo] } }
          : node),
    };
    const sanitized = sanitizeWorkflowMediaForPersist(legacy);
    const saved = JSON.parse(serializeWorkflow(legacy)) as { nodes: typeof sanitized.nodes };
    const imageContent = sanitized.nodes.find((node) => node.id === imageNode.id)?.content;
    const videoContent = sanitized.nodes.find((node) => node.id === videoNode.id)?.content;

    expect(imageContent?.kind === "image" && imageContent.assetIds).toEqual(["ast_legacy_image"]);
    expect(imageContent?.kind === "image" && imageContent.url).toBeUndefined();
    expect(imageContent?.kind === "image" && imageContent.urls?.[0]).toMatchObject({ url: "" });
    expect(videoContent?.kind === "video" && videoContent.assetIds).toEqual(["ast_legacy_video"]);
    expect(videoContent?.kind === "video" && videoContent.videoUrl).toBeUndefined();
    expect(videoContent?.kind === "video" && videoContent.references?.[0]?.resolvedUrl).toBeUndefined();
    expect(JSON.stringify(saved)).not.toMatch(/expires=|signature=/);
  });
});

describe("rehydrateWorkflowMedia", () => {
  test("resolves deliveryUrl from assetIds", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const stale = {
      ...created.workflow,
      projectId: "prj_1",
      nodes: created.workflow.nodes.map((item) =>
        item.id === node.id
          ? patchNodeMedia(item, "image", "https://cdn.example/expired.png", { assetIds: ["ast_1"], status: "success" })
          : item,
      ),
    };
    const next = await rehydrateWorkflowMedia(stale);
    const out = next.nodes.find((n) => n.id === node.id)!;
    if (out.content?.kind === "image") {
      expect(out.content.url).toBe("https://cdn.example/fresh.png");
    }
  });

  test("keeps failed image slots aligned while rehydrating delivery URLs", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const stale = {
      ...created.workflow,
      projectId: "prj_1",
      nodes: created.workflow.nodes.map((item) => item.id === node.id
        ? patchNodeMedia(item, "image", "https://cdn.example/old.png", {
            assetIds: ["ast_1", "", "ast_2"],
            imageAssets: [
              { url: "https://cdn.example/old.png", status: "success" },
              { url: "", status: "error", errorDetails: "生成失败" },
              { url: "https://cdn.example/old-two.png", status: "success" },
            ],
            status: "success",
          })
        : item),
    };

    const next = await rehydrateWorkflowMedia(stale);
    const out = next.nodes.find((n) => n.id === node.id)!;
    expect(out.content?.kind === "image" && out.content.urls?.map((asset) => typeof asset === "string" ? asset : `${asset.url}:${asset.status}`)).toEqual([
      "https://cdn.example/fresh.png:success",
      ":error",
      "https://cdn.example/fresh-two.png:success",
    ]);
    expect(out.content?.kind === "image" && out.content.assetIds).toEqual(["ast_1", "", "ast_2"]);
    expect(out.status).toBe("success");
  });

  test("turns an all-failed image delivery lookup into an error state", async () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const stale = {
      ...created.workflow,
      projectId: "prj_1",
      nodes: created.workflow.nodes.map((item) => item.id === node.id
        ? patchNodeMedia(item, "image", "https://cdn.example/old.png", { assetIds: ["missing"], status: "success" })
        : item),
    };

    const next = await rehydrateWorkflowMedia(stale);
    const out = next.nodes.find((n) => n.id === node.id)!;
    expect(out.status).toBe("error");
    expect(out.errorDetails).toBe("生成失败");
    expect(out.content?.kind === "image" && out.content.urls?.[0]).toMatchObject({ url: "", status: "error" });
  });
});

describe("deliveryRefFromUrl", () => {
  const signed = (path: string) => `${path}?expires=9999999999&signature=abc`;

  test("parses canonical delivery paths with and without the /api/backend prefix", () => {
    expect(deliveryRefFromUrl(signed("/api/v1/projects/prj_1/assets/ast_1/files/asf_1/content")))
      .toEqual({ projectId: "prj_1", assetId: "ast_1" });
    expect(deliveryRefFromUrl(signed("/api/backend/api/v1/projects/prj_1/assets/ast_2/files/asf_2/content")))
      .toEqual({ projectId: "prj_1", assetId: "ast_2" });
  });

  test("decodes url-encoded ids and accepts absolute urls", () => {
    expect(deliveryRefFromUrl(signed("https://cdn.example/api/v1/projects/prj%20x/assets/ast%2Fy/files/f/content")))
      .toEqual({ projectId: "prj x", assetId: "ast/y" });
  });

  test("returns null for unsigned paths, non-delivery urls, and session urls", () => {
    expect(deliveryRefFromUrl("/api/v1/projects/prj_1/assets/ast_1/files/f/content")).toBeNull();
    expect(deliveryRefFromUrl(signed("https://cdn.example/f.png"))).toBeNull();
    expect(deliveryRefFromUrl("blob:http://localhost/abc")).toBeNull();
    expect(deliveryRefFromUrl("")).toBeNull();
  });
});

describe("isAssetDeliveryUrlExpiring", () => {
  test("flags expired and near-expiry signed urls, ignores fresh and unsigned urls", () => {
    const now = Math.floor(Date.now() / 1000);
    expect(isAssetDeliveryUrlExpiring(`https://cdn.example/f.png?expires=${now - 1}&signature=x`)).toBe(true);
    expect(isAssetDeliveryUrlExpiring(`https://cdn.example/f.png?expires=${now + 20}&signature=x`)).toBe(true);
    expect(isAssetDeliveryUrlExpiring(`https://cdn.example/f.png?expires=${now + 300}&signature=x`)).toBe(false);
    expect(isAssetDeliveryUrlExpiring(`https://cdn.example/f.png?expires=${now - 1}`)).toBe(false);
    expect(isAssetDeliveryUrlExpiring("https://cdn.example/f.png")).toBe(false);
  });
});

describe("resolveAssetDeliveryUrls", () => {
  test("caches until 30 seconds before expiry and coalesces concurrent refreshes", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-09-29T00:00:00.000Z"));
      const projectId = "prj_delivery_cache";
      const [first] = await resolveAssetDeliveryUrls(projectId, ["ast_cache"]);
      const [cached] = await resolveAssetDeliveryUrls(projectId, ["ast_cache"]);
      expect(cached).toBe(first);
      expect(apiMock).toHaveBeenCalledTimes(1);

      vi.setSystemTime(new Date(Date.now() + 271_000));
      const [renewed] = await resolveAssetDeliveryUrls(projectId, ["ast_cache"]);
      expect(renewed).not.toBe(first);
      expect(apiMock).toHaveBeenCalledTimes(2);

      const parallel = await Promise.all([
        resolveAssetDeliveryUrls(projectId, ["ast_cache"], { forceRefresh: true }),
        resolveAssetDeliveryUrls(projectId, ["ast_cache"], { forceRefresh: true }),
      ]);
      expect(apiMock).toHaveBeenCalledTimes(3);
      expect(parallel[0]).toEqual(parallel[1]);
    } finally {
      vi.useRealTimers();
    }
  });
});
