// 导演台 3D 模型资产：后端签发的 deliveryUrl 是站内相对路径，GLTFLoader 直接 fetch，
// 必须经 /api/backend 代理，否则 404（与 canvas-media-persist 同一转换）。
import { beforeEach, describe, expect, test, vi } from "vitest";
import { listDirectorModelAssets, uploadDirectorModelAsset } from "./director-model-assets";

const { apiMock, createAssetMock, uploadAssetMock } = vi.hoisted(() => ({
  apiMock: vi.fn(), createAssetMock: vi.fn(), uploadAssetMock: vi.fn(),
}));
vi.mock("@/lib/auth/auth-client", () => ({
  api: apiMock,
  getStoredUser: () => null,
}));
vi.mock("@/lib/zhiying/library-asset-api", () => ({
  createProjectAsset: createAssetMock,
  uploadProjectAssetFile: uploadAssetMock,
}));

const RAW = "/api/v1/projects/prj_1/assets/ast_1/files/asf_1/content?expires=9999999999&signature=abc";

beforeEach(() => {
  apiMock.mockReset();
  createAssetMock.mockReset();
  uploadAssetMock.mockReset();
});

describe("listDirectorModelAssets", () => {
  test("proxies the backend-relative delivery url before it reaches the loader", async () => {
    apiMock.mockResolvedValue({
      assets: [{ assetId: "ast_1", type: "prop", name: "chair", tags: ["director", "model"], deliveryUrl: RAW }],
    });

    const [asset] = await listDirectorModelAssets("prj_1");

    expect(asset.data.url).toBe(`/api/backend${RAW}`);
  });

  test("passes an absolute url through unchanged", async () => {
    apiMock.mockResolvedValue({
      assets: [{
        assetId: "ast_2", type: "prop", name: "lamp", tags: ["director", "model"],
        deliveryUrl: "https://cdn.example/lamp.glb?expires=1&signature=x",
      }],
    });

    const [asset] = await listDirectorModelAssets("prj_1");

    expect(asset.data.url).toBe("https://cdn.example/lamp.glb?expires=1&signature=x");
  });

  test("drops assets whose url is not browser-reachable", async () => {
    apiMock.mockResolvedValue({
      assets: [{
        assetId: "ast_3", type: "prop", name: "ghost", tags: ["director", "model"],
        metadata: { url: "storage://projects/p/assets/a/preview/f.glb" },
      }],
    });

    expect(await listDirectorModelAssets("prj_1")).toEqual([]);
  });
});

describe("uploadDirectorModelAsset", () => {
  test("returns a browser-reachable (proxied) url", async () => {
    createAssetMock.mockResolvedValue({ assetId: "ast_9", deliveryUrl: RAW });
    uploadAssetMock.mockResolvedValue({ fileId: "asf_9", deliveryUrl: RAW });

    const asset = await uploadDirectorModelAsset("prj_1", new File(["glb"], "chair.glb", { type: "model/gltf-binary" }));

    expect(asset.data.url).toBe(`/api/backend${RAW}`);
    expect(asset.data.storageKey).toBe("ast_9");
  });
});
