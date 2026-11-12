/**
 * K4 节点级媒体版本历史 API 契约：端点路径、行映射、浏览器地址前缀。
 * 弹窗测试注入 io，覆盖不到真实请求形状；这里锁住 /media-history 的实际接线。
 */

import assert from "node:assert/strict";
import { beforeEach, test, vi } from "vitest";

const apiMock = vi.fn<(path: string) => Promise<unknown>>();
vi.mock("@/lib/auth/auth-client", () => ({
  api: (path: string) => apiMock(path),
  apiUploadWithProgress: vi.fn(),
}));

const { fetchNodeMediaHistory } = await import("./node-media-history-api");

beforeEach(() => { apiMock.mockReset(); });

const ROW = {
  submissionId: "sub_1",
  createdAt: "2026-10-17T09:00:00Z",
  modality: "image",
  model: "model-a",
  promptSummary: "雨夜街头",
  assetIds: ["ast_1"],
  urls: ["/api/v1/projects/p1/assets/ast_1/files/f1/content?expires=1&signature=s"],
};

test("fetchNodeMediaHistory 走项目+节点路径，并把投递地址转成浏览器代理地址", async () => {
  apiMock.mockResolvedValue({ items: [ROW] });

  const items = await fetchNodeMediaHistory("p 1", "node/1");

  assert.deepEqual(apiMock.mock.calls[0], ["/api/v1/projects/p%201/nodes/node%2F1/media-history"]);
  assert.equal(items.length, 1);
  assert.equal(items[0]!.submissionId, "sub_1");
  assert.equal(items[0]!.model, "model-a");
  assert.equal(items[0]!.promptSummary, "雨夜街头");
  assert.deepEqual(items[0]!.assetIds, ["ast_1"]);
  assert.equal(
    items[0]!.urls[0],
    "/api/backend/api/v1/projects/p1/assets/ast_1/files/f1/content?expires=1&signature=s",
  );
});

test("缺 submissionId 的行与非数组 items 不炸，返回空列表", async () => {
  apiMock.mockResolvedValue({ items: [{ model: "x" }, null, "nope"] });
  assert.deepEqual(await fetchNodeMediaHistory("p1", "n1"), []);

  apiMock.mockResolvedValue({});
  assert.deepEqual(await fetchNodeMediaHistory("p1", "n1"), []);
});

test("存储内部 URI 不下发给浏览器", async () => {
  apiMock.mockResolvedValue({ items: [{ ...ROW, urls: ["storage://bucket/a.png"] }] });

  const items = await fetchNodeMediaHistory("p1", "n1");

  assert.deepEqual(items[0]!.urls, []);
  assert.deepEqual(items[0]!.assetIds, ["ast_1"], "资产 id 仍保留，供「设为当前」写回");
});
