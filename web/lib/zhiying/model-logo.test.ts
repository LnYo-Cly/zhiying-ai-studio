import { afterEach, expect, test, vi } from "vitest";

import { MODEL_LOGO_CACHE_CONTROL, fetchModelLogo, modelLogoUrl } from "./model-logo";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("modelLogoUrl 指向同源代理并转义 provider", () => {
  expect(modelLogoUrl("agnes")).toBe("/api/model-logo?provider=agnes");
  expect(modelLogoUrl("a b")).toBe("/api/model-logo?provider=a%20b");
});

test("代理上游 logo 并下发长缓存头", async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
  const fetchMock = vi.fn(async () => new Response(svg, { status: 200, headers: { "content-type": "image/svg+xml" } }));
  vi.stubGlobal("fetch", fetchMock);

  const response = await fetchModelLogo("agnes");

  expect(fetchMock).toHaveBeenCalledWith("https://models.dev/logos/agnes.svg", { cache: "no-store" });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe(MODEL_LOGO_CACHE_CONTROL);
  expect(response.headers.get("content-type")).toBe("image/svg+xml");
  expect(await response.text()).toBe(svg);
});

test("非法 provider 不回源，直接 400", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);

  const response = await fetchModelLogo("../secrets");

  expect(response.status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("上游缺图原样返回 404，不伪造缓存", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));

  const response = await fetchModelLogo("nope");

  expect(response.status).toBe(404);
});
