/**
 * C2 项目活动流 API 契约：路径、项目 id 编码、limit 参数、字段归一化与错误透传。
 */

import { afterEach, expect, test, vi } from "vitest";

const apiMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/auth-client", () => ({ api: apiMock }));

const { listProjectActivity } = await import("./project-activity-api");

afterEach(() => {
  apiMock.mockReset();
});

test("listProjectActivity 默认 limit=40，项目 id 被 URL 编码", async () => {
  apiMock.mockResolvedValue({
    projectId: "prj 1",
    items: [
      {
        id: "act_1",
        category: "generation",
        kind: "image.generate",
        actorId: "u_1",
        actorName: "林澈",
        summary: "生成了 3 张分镜图",
        detail: "第 12 镜 · 雨夜天台",
        nodeId: "node_a",
        occurredAt: "2026-11-20T11:58:00.000Z",
      },
    ],
  });

  const activity = await listProjectActivity("prj 1");

  expect(apiMock).toHaveBeenCalledTimes(1);
  expect(apiMock.mock.calls[0]?.[0]).toBe("/api/v1/projects/prj%201/activity?limit=40");
  expect(activity.projectId).toBe("prj 1");
  expect(activity.items).toEqual([
    {
      id: "act_1",
      category: "generation",
      kind: "image.generate",
      actorId: "u_1",
      actorName: "林澈",
      summary: "生成了 3 张分镜图",
      detail: "第 12 镜 · 雨夜天台",
      nodeId: "node_a",
      occurredAt: "2026-11-20T11:58:00.000Z",
    },
  ]);
});

test("limit 显式传入时进入查询串，缺失字段归一化为空串/ null", async () => {
  apiMock.mockResolvedValue({
    items: [{ id: "act_2", category: "comment", summary: "回复了评论" }],
  });

  const activity = await listProjectActivity("prj_2", 10);

  expect(apiMock.mock.calls[0]?.[0]).toBe("/api/v1/projects/prj_2/activity?limit=10");
  expect(activity.projectId).toBe("prj_2");
  expect(activity.items[0]).toEqual({
    id: "act_2",
    category: "comment",
    kind: "",
    actorId: "",
    actorName: "",
    summary: "回复了评论",
    detail: null,
    nodeId: null,
    occurredAt: "",
  });
});

test("items 不是数组时返回空列表而不是抛错", async () => {
  apiMock.mockResolvedValue({ projectId: "p" });

  const activity = await listProjectActivity("p");

  expect(activity.items).toEqual([]);
});

test("api() 因非 2xx 抛错时原样透传", async () => {
  apiMock.mockRejectedValue(new Error("HTTP 503"));

  await expect(listProjectActivity("p")).rejects.toThrow(/HTTP 503/);
});
