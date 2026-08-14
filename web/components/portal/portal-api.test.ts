import { afterEach, expect, test, vi } from "vitest";
import { fetchShowcaseWorks, parsePortalOverview } from "./portal-api";

const summaryValue = {
  schemaVersion: "1",
  auth: { authenticated: false, loginRequired: true },
  banners: [{ id: "banner-1", title: "首映季", imageAssetId: "asset-banner", videoAssetId: "asset-video", sortOrder: 1, enabled: true }],
  skills: [{ id: "skill-1", name: "分镜规划", available: true }],
  categories: [{ id: "all", label: "全部", sortOrder: 0 }],
  recentProjects: [],
  works: { items: [], hasMore: false },
  composer: { enabled: true, placeholder: "说说你的创意", maxLength: 500 },
};

afterEach(() => vi.restoreAllMocks());

test("parses the portal contract without inventing asset URLs", () => {
  const summary = parsePortalOverview(summaryValue);
  expect(summary.banners[0].imageAssetId).toBe("asset-banner");
  expect(summary.banners[0].videoAssetId).toBe("asset-video");
  expect(summary.skills[0].name).toBe("分镜规划");
  expect(summary.works.items).toEqual([]);
});

test("keeps runtime Skill fields out of the public portal projection", () => {
  const summary = parsePortalOverview({
    ...summaryValue,
    skills: [{
      id: "skill-1",
      name: "分镜规划",
      available: true,
      runtimeName: "storyboard-planner",
      content: "# internal runtime instructions",
    }],
  });

  expect(summary.skills[0]).not.toHaveProperty("runtimeName");
  expect(summary.skills[0]).not.toHaveProperty("content");
});

test("rejects an unsupported portal schema", () => {
  expect(() => parsePortalOverview({ ...summaryValue, schemaVersion: "2" })).toThrow("协议版本不受支持");
});

test("sends cursor and submitted filters to the works endpoint", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ items: [], nextCursor: "next-2", hasMore: true }), { status: 200 }));
  await fetchShowcaseWorks({ categoryId: "animation", query: "雨夜", cursor: "next-1", limit: 20 });
  // 匿名且内存无 token 时，api() 会先静默 refresh 一次再发业务请求，按路径找 works 调用。
  const requestUrl = fetchMock.mock.calls.map((call) => String(call[0])).find((url) => url.includes("/works"));
  expect(requestUrl).toContain("categoryId=animation");
  expect(requestUrl).toContain("query=%E9%9B%A8%E5%A4%9C");
  expect(requestUrl).toContain("cursor=next-1");
});
