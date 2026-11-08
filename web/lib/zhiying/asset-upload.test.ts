/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn(), apiUploadWithProgress: vi.fn() }));
import { api, apiUploadWithProgress } from "@/lib/auth/auth-client";
import { sha256HexOfBlob, uploadAssetFileWithHandshake } from "@/lib/zhiying/asset-upload";

const mockedApi = vi.mocked(api);
const mockedUpload = vi.mocked(apiUploadWithProgress);

describe("asset-upload 五步握手", () => {
  beforeEach(() => { mockedApi.mockReset(); mockedUpload.mockReset(); });

  it("sha256HexOfBlob 产出 64 位小写 hex(Web Crypto)", async () => {
    const hash = await sha256HexOfBlob(new Blob(["abc"]));
    expect(hash).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("initiate 命中 ready 直接短路:零字节请求,仅一次调用", async () => {
    mockedApi.mockResolvedValueOnce({ status: "ready", fileId: "asf_1", deliveryUrl: "/d" });
    const blob = new Blob(["dup-content"], { type: "image/png" });
    const res = await uploadAssetFileWithHandshake("prj_1", "ast_1", blob, "a.png");
    expect(res.fileId).toBe("asf_1");
    expect(mockedApi).toHaveBeenCalledTimes(1);
    const [url, init] = mockedApi.mock.calls[0];
    expect(url).toContain("/files/initiate");
    expect((init?.body as { contentHash: string }).contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("未命中走完整链:initiate → multipart PUT → complete 携客户端元数据", async () => {
    mockedApi
      .mockResolvedValueOnce({ status: "upload_required" }) // initiate
      .mockResolvedValueOnce({ fileId: "asf_9", deliveryUrl: "/d9" }) // PUT
      .mockResolvedValueOnce({ fileId: "asf_9", deliveryUrl: "/d9" }); // complete
    const blob = new Blob(["bytes"], { type: "application/octet-stream" });
    const res = await uploadAssetFileWithHandshake("prj_1", "ast_1", blob, "b.bin");
    expect(res.fileId).toBe("asf_9");
    expect(mockedApi).toHaveBeenCalledTimes(3);
    expect(mockedApi.mock.calls[1][0]).toContain("/files?kind=original");
    expect(mockedApi.mock.calls[1][1]?.formData).toBeInstanceOf(FormData);
    expect(mockedApi.mock.calls[2][0]).toContain("/files/complete");
    const body = mockedApi.mock.calls[2][1]?.body as { contentHash: string; kind: string; metadata: unknown };
    expect(body.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(body.kind).toBe("original");
  });

  it("crypto.subtle 缺席时退化为单次直传", async () => {
    // 还原的是 globalThis.crypto 本身的描述符；之前误存 crypto.subtle 的描述符，导致后续用例拿不到哈希。
    const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true });
    try {
      mockedApi.mockResolvedValueOnce({ fileId: "asf_raw" });
      const res = await uploadAssetFileWithHandshake("prj_1", "ast_1", new Blob(["x"]), "x.bin");
      expect(res.fileId).toBe("asf_raw");
      expect(mockedApi).toHaveBeenCalledTimes(1);
      expect(mockedApi.mock.calls[0][0]).toContain("/files?kind=original");
    } finally {
      if (original) Object.defineProperty(globalThis, "crypto", original);
    }
  });

  it("不传 onProgress 时字节步仍走 api()，绝不走 XHR 通道", async () => {
    mockedApi
      .mockResolvedValueOnce({ status: "upload_required" })
      .mockResolvedValueOnce({ fileId: "asf_9", deliveryUrl: "/d9" })
      .mockResolvedValueOnce({ fileId: "asf_9", deliveryUrl: "/d9" });
    const blob = new Blob(["bytes"], { type: "application/octet-stream" });
    await uploadAssetFileWithHandshake("prj_1", "ast_1", blob, "b.bin");
    expect(mockedApi).toHaveBeenCalledTimes(3);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("传 onProgress 时字节步走 XHR 通道，进度单调到 1", async () => {
    mockedApi
      .mockResolvedValueOnce({ status: "upload_required" })
      .mockResolvedValueOnce({ fileId: "asf_9", deliveryUrl: "/d9" });
    mockedUpload.mockImplementation(async (_path, _formData, onProgress) => {
      onProgress?.(0.25);
      onProgress?.(0.5);
      onProgress?.(0.9);
      onProgress?.(1);
      return { fileId: "asf_9", deliveryUrl: "/d9" };
    });
    const seen: number[] = [];
    const blob = new Blob(["bytes"], { type: "video/mp4" });
    const res = await uploadAssetFileWithHandshake("prj_1", "ast_1", blob, "v.mp4", "original", (f) => seen.push(f));
    expect(res.fileId).toBe("asf_9");
    expect(mockedUpload).toHaveBeenCalledTimes(1);
    expect(mockedUpload.mock.calls[0][0]).toContain("/files?kind=original");
    expect(mockedUpload.mock.calls[0][1]).toBeInstanceOf(FormData);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen[0]).toBeGreaterThanOrEqual(0);
    expect(seen.at(-1)).toBe(1);
    for (let i = 1; i < seen.length; i += 1) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
  });

  it("判重命中 initiate=ready 直接回调 1，不发字节请求", async () => {
    mockedApi.mockResolvedValueOnce({ status: "ready", fileId: "asf_1", deliveryUrl: "/d" });
    const seen: number[] = [];
    await uploadAssetFileWithHandshake("prj_1", "ast_1", new Blob(["dup"]), "a.png", "original", (f) => seen.push(f));
    expect(seen).toEqual([1]);
    expect(mockedApi).toHaveBeenCalledTimes(1);
    expect(mockedUpload).not.toHaveBeenCalled();
  });
});
