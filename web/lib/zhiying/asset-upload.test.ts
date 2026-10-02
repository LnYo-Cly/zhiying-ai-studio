// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn() }));
import { api } from "@/lib/auth/auth-client";
import { sha256HexOfBlob, uploadAssetFileWithHandshake } from "@/lib/zhiying/asset-upload";

const mockedApi = vi.mocked(api);

describe("asset-upload 五步握手", () => {
  beforeEach(() => mockedApi.mockReset());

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
    const subtle = Object.getOwnPropertyDescriptor(globalThis.crypto ?? {}, "subtle");
    Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true });
    mockedApi.mockResolvedValueOnce({ fileId: "asf_raw" });
    const res = await uploadAssetFileWithHandshake("prj_1", "ast_1", new Blob(["x"]), "x.bin");
    expect(res.fileId).toBe("asf_raw");
    expect(mockedApi).toHaveBeenCalledTimes(1);
    expect(mockedApi.mock.calls[0][0]).toContain("/files?kind=original");
    if (subtle) Object.defineProperty(globalThis, "crypto", subtle);
  });
});
